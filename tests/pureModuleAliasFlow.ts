import type { Variable } from '@typescript-eslint/scope-manager';
import { Visitor } from 'oxc-parser';
import type {
  AssignmentExpression,
  AssignmentTarget,
  CallExpression,
  Expression,
  ExpressionStatement,
  ForInStatement,
  ForOfStatement,
  FunctionBody,
  Program,
  VariableDeclaration,
  VisitorObject,
} from 'oxc-parser';

import {
  isFunctionLiteral,
  patternBindingPaths,
  targetBindings,
  unwrapExpression,
} from './pureModuleBindingFacts.js';
import type {
  BindingFacts,
  FunctionNode,
  Identifier,
  ScopeFacts,
  StatementList,
} from './pureModuleBindingFacts.js';
import { functionNodeOf, scopeDepth } from './pureModuleScopeManager.js';
import type { ScopeVariables } from './pureModuleScopeManager.js';

// A write to a binding, with what the flow needs to know about where it sits. `body` marks a loop
// head, which runs only for a read inside that loop's body. `suspended` marks a write after the
// enclosing function suspended, so a caller learns of it only when its promise settles.
interface Write {
  at: number;
  body: { end: number; start: number } | undefined;
  path: string | undefined;
  suspended: boolean;
  top: boolean;
}

interface Frame {
  body: StatementList | undefined;
  definite: Map<Variable, Write>;
  heads: Map<Variable, Write>;
  node: FunctionNode | undefined;
  owner: Variable | undefined;
  possible: Map<Variable, string[]>;
  suspended: boolean;
}

interface FunctionEffect {
  definite: Map<Variable, string | undefined>;
  possible: Map<Variable, string[]>;
  settled: Map<Variable, string | undefined>;
}

// Every member the flow supplies. Deriving the type from `ScopeFacts` makes a new fact a compile error
// here unless the binding facts supply it.
type AliasFlow = Omit<ScopeFacts, 'kindOf' | 'pathOfValue'>;

const withinBody = (write: Write, offset: number): boolean =>
  write.body !== undefined && write.body.start <= offset && offset < write.body.end;

const addGlobal = (
  globals: Map<Variable, string[]>,
  variable: Variable,
  path: string | undefined,
): void => {
  if (path === undefined) {
    return;
  }

  const known = globals.get(variable) ?? [];

  if (!known.includes(path)) {
    known.push(path);
    globals.set(variable, known);
  }
};

// `Visitor` walks a program, so a function body is wrapped in one to read its statements.
const bodyProgram = (body: FunctionBody): Program => ({
  body: [body],
  end: body.end,
  hashbang: null,
  sourceType: 'module',
  start: body.start,
  type: 'Program',
});

const isOuter = (variable: Variable, depth: number): boolean => scopeDepth(variable.scope) < depth;

// A call statement may be awaited, and a TypeScript wrapper may surround either. An awaited call
// finishes the called function, so its writes after a suspension reach the caller too.
const calledByStatement = (
  node: ExpressionStatement,
): { awaited: boolean; call: CallExpression } | undefined => {
  let value = unwrapExpression(node.expression);
  let awaited = false;

  while (value.type === 'AwaitExpression') {
    value = unwrapExpression(value.argument);
    awaited = true;
  }

  return value.type === 'CallExpression' ? { awaited, call: value } : undefined;
};

// The walk that feeds the flow: functions, statement lists, conditionals, loops, declarations, and
// calls.
export const flowVisitors = (facts: ScopeFacts): VisitorObject => ({
  ArrowFunctionExpression: facts.enterFunction,
  'ArrowFunctionExpression:exit': facts.exit,
  AssignmentExpression: facts.assignExpression,
  'AwaitExpression:exit': facts.suspend,
  BlockStatement: facts.enterList,
  'BlockStatement:exit': facts.exitList,
  ConditionalExpression: facts.enterConditional,
  'ConditionalExpression:exit': facts.exitConditional,
  DoWhileStatement: facts.enterConditional,
  'DoWhileStatement:exit': facts.exitConditional,
  'CallExpression:exit': facts.callExpression,
  'ExpressionStatement:exit': facts.callStatement,
  ForInStatement: facts.enterLoop,
  'ForInStatement:exit': facts.exitLoop,
  ForOfStatement: facts.enterLoop,
  'ForOfStatement:exit': facts.exitLoop,
  ForStatement: facts.enterConditional,
  'ForStatement:exit': facts.exitConditional,
  FunctionDeclaration: facts.enterFunction,
  'FunctionDeclaration:exit': facts.exit,
  FunctionExpression: facts.enterFunction,
  'FunctionExpression:exit': facts.exit,
  IfStatement: facts.enterConditional,
  'IfStatement:exit': facts.exitConditional,
  LogicalExpression: facts.enterConditional,
  'LogicalExpression:exit': facts.exitConditional,
  SwitchCase: facts.enterList,
  'SwitchCase:exit': facts.exitList,
  SwitchStatement: facts.enterConditional,
  'SwitchStatement:exit': facts.exitConditional,
  TSDeclareFunction: facts.enterFunction,
  'TSDeclareFunction:exit': facts.exit,
  TSEmptyBodyFunctionExpression: facts.enterFunction,
  'TSEmptyBodyFunctionExpression:exit': facts.exit,
  TryStatement: facts.enterConditional,
  'TryStatement:exit': facts.exitConditional,
  VariableDeclaration: facts.declare,
  'VariableDeclaration:exit': facts.suspendDeclaration,
  WhileStatement: facts.enterConditional,
  'WhileStatement:exit': facts.exitConditional,
});

export const createAliasFlow = (
  program: Program,
  variables: ScopeVariables,
  bindings: BindingFacts,
  facts: ScopeFacts,
): AliasFlow => {
  const { declarations, variableOf } = variables;
  const { loopKinds, pathOfValue, paths, patternKind, staticPathOf, valueKind } = bindings;

  // The module frame first, then one frame per enclosing function. An assignment inside a function
  // changes a binding declared outside it only until that function returns, and only a call of that
  // function carries the change into the calling frame.
  const frames: Frame[] = [
    {
      body: program,
      definite: new Map(),
      heads: new Map(),
      node: undefined,
      owner: undefined,
      possible: new Map(),
      suspended: false,
    },
  ];

  // A function literal that a call runs at once has no binding, so its effect is keyed by its node.
  const effects = new Map<Variable | FunctionNode, FunctionEffect>();
  const owners = new Map<object, Variable>();
  const collecting = new Set<Variable>();
  const lists: StatementList[] = [program];
  const conditionalStack: number[] = [];
  const loopRestores: [Variable, Write | undefined][][] = [];
  let conditionalDepth = 0;

  const currentFrame = (): Frame => {
    const frame = frames.at(-1);

    if (frame === undefined) {
      throw new Error('the binding scope stack would empty');
    }

    return frame;
  };

  const currentList = (): StatementList => {
    const list = lists.at(-1);

    if (list === undefined) {
      throw new Error('the statement list stack would empty');
    }

    return list;
  };

  const inBodyList = (frame: Frame): boolean =>
    frame.body === undefined || currentList() === frame.body;

  const writeTop = (frame: Frame): boolean => conditionalDepth === 0 && inBodyList(frame);

  const applyDefinite = (
    variable: Variable,
    path: string | undefined,
    at: number,
    suspended: boolean,
  ): void => {
    const frame = currentFrame();

    frame.definite.set(variable, {
      at,
      body: undefined,
      path,
      suspended,
      top: writeTop(frame),
    });

    frame.possible.delete(variable);
  };

  const addPossible = (variable: Variable, path: string | undefined): void => {
    addGlobal(currentFrame().possible, variable, path);
  };

  // The values that reach a read are the last definite write before it and every write that is not
  // definite, because a write that may not run can add a global value and never clear one.
  const resolvePath = (
    variable: Variable,
    offset: number,
  ): { candidates: string[]; definite: string | undefined } => {
    const possible = new Set<string>();
    let definite: string | undefined;
    let found = false;
    const innermost = frames.length - 1;

    for (let index = innermost; index >= 0 && !found; index -= 1) {
      const frame = frames.at(index);

      if (frame === undefined) {
        continue;
      }

      for (const path of frame.possible.get(variable) ?? []) {
        possible.add(path);
      }

      const head = frame.heads.get(variable);
      const write = frame.definite.get(variable);
      // A definite write always runs in its own list, so a later read in the same frame sees it.
      const fromOuterFrame = index !== innermost;
      const writeRan = write !== undefined && write.at < offset;
      const writeApplies = fromOuterFrame ? write !== undefined : writeRan;
      const headApplies = head !== undefined && withinBody(head, offset);

      // The later of a loop head and a write in its body wins.
      let later: Write | undefined;

      if (writeApplies && write !== undefined) {
        const headWins = headApplies && head.at > write.at;

        later = headWins ? head : write;
      } else if (headApplies) {
        later = head;
      }

      if (later !== undefined) {
        definite = later.path;
        found = true;
      }
    }

    // A read may come before the declaration that sets the path, such as a hoisted `var`, so the
    // path falls back to the value the declarator starts with.
    if (!found) {
      definite = paths.has(variable) ? paths.get(variable) : staticPathOf(variable);
    }

    if (definite !== undefined) {
      possible.delete(definite);
    }

    const candidates = definite === undefined ? [...possible] : [definite, ...possible];

    return { candidates, definite };
  };

  const definiteGlobalPathOf = (node: Identifier): string | undefined => {
    const variable = variableOf(node);

    return variable === undefined ? undefined : resolvePath(variable, node.start).definite;
  };

  const candidateGlobalPathsOf = (node: Identifier): string[] => {
    const variable = variableOf(node);

    return variable === undefined ? [] : resolvePath(variable, node.start).candidates;
  };

  // A binding keeps the writes of the function it holds, whether it starts with that function or is
  // assigned one later.
  const registerOwner = (variable: Variable | undefined, value: Expression | null): void => {
    if (variable === undefined || value === null) {
      return;
    }

    const functionValue = unwrapExpression(value);

    if (isFunctionLiteral(functionValue)) {
      owners.set(functionValue, variable);
    }
  };

  // A value that may hold more than one global keeps each of them.
  const addValueGlobals = (
    variable: Variable | undefined,
    value: Expression | null,
    path: string | undefined,
  ): void => {
    if (variable === undefined || value === null) {
      return;
    }

    const identifier = unwrapExpression(value);

    if (identifier.type !== 'Identifier') {
      return;
    }

    for (const global of candidateGlobalPathsOf(identifier)) {
      if (global !== path) {
        addPossible(variable, global);
      }
    }
  };

  const declare = (node: VariableDeclaration): void => {
    for (const declarator of node.declarations) {
      const path = pathOfValue(declarator.init);

      for (const binding of patternBindingPaths(declarator.id, path)) {
        const variable = declarations.get(binding.identifier);

        if (variable !== undefined) {
          paths.set(variable, binding.path);

          if (declarator.id.type === 'Identifier') {
            addValueGlobals(variable, declarator.init, binding.path);
          }
        }
      }

      if (declarator.id.type !== 'Identifier') {
        continue;
      }

      registerOwner(declarations.get(declarator.id), declarator.init);
    }
  };

  // A `for...of` head binds each item from the iterable, so its kind follows the iterable.

  const declareLoop = (node: ForOfStatement): void => {
    if (node.left.type !== 'VariableDeclaration') {
      return;
    }

    for (const declarator of node.left.declarations) {
      const kind =
        declarator.id.type === 'Identifier' ? valueKind(node.right) : patternKind(node.right);

      for (const binding of patternBindingPaths(declarator.id, undefined)) {
        const variable = declarations.get(binding.identifier);

        if (variable !== undefined) {
          loopKinds.set(variable, kind);
        }
      }
    }
  };

  const setGlobalPath = (node: Identifier, path: string | undefined): void => {
    const variable = variableOf(node);

    if (variable === undefined) {
      return;
    }

    if (conditionalDepth === 0) {
      applyDefinite(variable, path, node.start, currentFrame().suspended);
    } else {
      addPossible(variable, path);
    }
  };

  const assignPattern = (target: AssignmentTarget, path: string | undefined): void => {
    for (const binding of targetBindings(target, path)) {
      setGlobalPath(binding.identifier, binding.path);
    }
  };

  // An assignment replaces the value a binding holds, so its global path follows the right side.
  // A compound assignment may keep the old value, so it clears the path.
  const assignExpression = (node: AssignmentExpression): void => {
    if (node.left.type === 'MemberExpression') {
      return;
    }

    const path = node.operator === '=' ? pathOfValue(node.right) : undefined;

    assignPattern(node.left, path);

    if (node.left.type === 'Identifier' && node.operator === '=') {
      const variable = variableOf(node.left);

      registerOwner(variable, node.right);
      addValueGlobals(variable, node.right, path);
    }
  };

  // The net effect a called function has on the bindings declared outside it. A write after the
  // function suspended reaches the caller only once its promise settles.
  const effectOfFrame = (frame: Frame, depth: number): FunctionEffect => {
    const effect: FunctionEffect = { definite: new Map(), possible: new Map(), settled: new Map() };

    for (const [variable, write] of frame.definite) {
      if (!isOuter(variable, depth)) {
        continue;
      }

      if (!write.top) {
        addGlobal(effect.possible, variable, write.path);
      } else if (write.suspended) {
        effect.settled.set(variable, write.path);
      } else {
        effect.definite.set(variable, write.path);
      }
    }

    for (const [variable, globals] of frame.possible) {
      if (!isOuter(variable, depth)) {
        continue;
      }

      for (const path of globals) {
        addGlobal(effect.possible, variable, path);
      }
    }

    return effect;
  };

  // A write after the frame suspends may run after the calling code, so the check cannot prove it
  // ran before a read in the caller.
  const suspend = (): void => {
    currentFrame().suspended = true;
  };

  // An `await using` declaration awaits its value before the next statement runs, so it suspends the
  // frame like an `await`.
  const suspendDeclaration = (node: VariableDeclaration): void => {
    if (node.kind === 'await using') {
      suspend();
    }
  };

  const recordEffect = (frame: Frame): void => {
    if (frame.owner === undefined && frame.node === undefined) {
      return;
    }

    const effect = effectOfFrame(frame, frames.length - 1);

    // A generator runs its body only when its result is iterated, which the walk does not track, so
    // every write of its body can only add a value.
    if (frame.node?.generator === true) {
      for (const [variable, path] of [...effect.definite, ...effect.settled]) {
        addGlobal(effect.possible, variable, path);
      }

      effect.definite.clear();
      effect.settled.clear();
    }

    if (frame.owner !== undefined) {
      effects.set(frame.owner, effect);
    }

    if (frame.node !== undefined) {
      effects.set(frame.node, effect);
    }
  };

  const enterFunction = (node: FunctionNode): void => {
    conditionalStack.push(conditionalDepth);
    conditionalDepth = 0;

    const body = node.body?.type === 'BlockStatement' ? node.body : undefined;

    const named =
      node.type === 'FunctionDeclaration' && node.id !== null
        ? declarations.get(node.id)
        : undefined;

    frames.push({
      body,
      definite: new Map(),
      heads: new Map(),
      node,
      owner: owners.get(node) ?? named,
      possible: new Map(),
      suspended: false,
    });
  };

  const exit = (): void => {
    if (frames.length === 1) {
      throw new Error('the binding scope stack would empty');
    }

    recordEffect(currentFrame());
    frames.pop();
    conditionalDepth = conditionalStack.pop() ?? 0;
  };

  const enterList = (node: StatementList): void => {
    lists.push(node);
  };

  const exitList = (): void => {
    if (lists.length === 1) {
      throw new Error('the statement list stack would empty');
    }

    lists.pop();
  };

  const enterConditional = (): void => {
    conditionalDepth += 1;
  };

  const exitConditional = (): void => {
    conditionalDepth -= 1;
  };

  const enterLoop = (node: ForInStatement | ForOfStatement): void => {
    if (node.type === 'ForOfStatement') {
      declareLoop(node);
    }

    conditionalDepth += 1;

    const frame = currentFrame();
    const restores: [Variable, Write | undefined][] = [];
    const body = { end: node.body.end, start: node.body.start };

    if (node.left.type !== 'VariableDeclaration') {
      for (const binding of targetBindings(node.left, undefined)) {
        const variable = variableOf(binding.identifier);

        if (variable === undefined) {
          continue;
        }

        restores.push([variable, frame.heads.get(variable)]);

        frame.heads.set(variable, {
          at: body.start,
          body,
          path: binding.path,
          suspended: frame.suspended,
          top: false,
        });
      }
    }

    loopRestores.push(restores);
  };

  const exitLoop = (node: ForInStatement | ForOfStatement): void => {
    const frame = currentFrame();

    for (const [variable, previous] of loopRestores.pop() ?? []) {
      if (previous === undefined) {
        frame.heads.delete(variable);
      } else {
        frame.heads.set(variable, previous);
      }
    }

    conditionalDepth -= 1;

    // A `for await` loop suspends the frame like an `await`, so a write after it may not run.
    if (node.type === 'ForOfStatement' && node.await) {
      suspend();
    }
  };

  // A hoisted declaration is walked after a call that reaches it, so the call reads its writes now.
  const collectEffect = (variable: Variable): FunctionEffect | undefined => {
    const known = effects.get(variable);

    if (known !== undefined) {
      return known;
    }

    const declaration = functionNodeOf(variable);

    if (declaration?.body == null || collecting.has(variable)) {
      return undefined;
    }

    collecting.add(variable);
    enterFunction(declaration);
    new Visitor(flowVisitors(facts)).visit(bodyProgram(declaration.body));
    exit();
    collecting.delete(variable);

    return effects.get(variable);
  };

  // A call runs its function's writes. A call that runs unconditionally makes them definite, and
  // only an awaited call statement completes a write that ran after the callee suspended. Those
  // writes reach the caller after it suspended at its own await.
  const applyCallEffect = (
    effect: FunctionEffect,
    definite: boolean,
    settled: boolean,
    suspended: boolean,
    at: number,
  ): void => {
    for (const [target, path] of effect.definite) {
      if (definite) {
        applyDefinite(target, path, at, suspended);
      } else {
        addPossible(target, path);
      }
    }

    for (const [target, path] of effect.settled) {
      if (settled) {
        applyDefinite(target, path, at, true);
      } else {
        addPossible(target, path);
      }
    }

    for (const [target, globals] of effect.possible) {
      for (const path of globals) {
        addPossible(target, path);
      }
    }
  };

  const effectOfCall = (node: CallExpression): FunctionEffect | undefined => {
    const callee = unwrapExpression(node.callee);

    if (callee.type === 'Identifier') {
      const variable = variableOf(callee);

      return variable === undefined ? undefined : collectEffect(variable);
    }

    return isFunctionLiteral(callee) ? effects.get(callee) : undefined;
  };

  // A call's suspension is the frame's state when the callee starts: its arguments have run, and the
  // statement's own await has not suspended the frame yet.
  const callSuspension = new Map<CallExpression, boolean>();

  const callStatement = (node: ExpressionStatement): void => {
    const statement = calledByStatement(node);

    if (statement === undefined) {
      return;
    }

    const effect = effectOfCall(statement.call);

    if (effect === undefined) {
      return;
    }

    const definite = conditionalDepth === 0;
    const suspended = callSuspension.get(statement.call) ?? currentFrame().suspended;

    applyCallEffect(effect, definite, definite && statement.awaited, suspended, node.start);
  };

  const callExpression = (node: CallExpression): void => {
    callSuspension.set(node, currentFrame().suspended);

    const effect = effectOfCall(node);

    if (effect !== undefined) {
      applyCallEffect(effect, false, false, false, node.start);
    }
  };

  return {
    assignExpression,
    callExpression,
    callStatement,
    candidateGlobalPathsOf,
    declare,
    definiteGlobalPathOf,
    enterConditional,
    enterFunction,
    enterList,
    enterLoop,
    exit,
    exitConditional,
    exitList,
    exitLoop,
    suspend,
    suspendDeclaration,
  };
};
