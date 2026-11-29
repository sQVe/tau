import { DefinitionType, ScopeType, analyze } from '@typescript-eslint/scope-manager';
import type { Reference, Scope, Variable } from '@typescript-eslint/scope-manager';
import { Visitor } from 'oxc-parser';
import type {
  ArrowFunctionExpression,
  AssignmentTarget,
  BindingIdentifier,
  BindingPattern,
  BindingRestElement,
  AssignmentExpression,
  BlockStatement,
  CallExpression,
  Expression,
  ExpressionStatement,
  ForInStatement,
  ForOfStatement,
  Function,
  FunctionBody,
  IdentifierReference,
  MemberExpression,
  ParamPattern,
  Program,
  PropertyKey,
  SwitchCase,
  TSParameterProperty,
  VariableDeclaration,
  VariableDeclarator,
  VisitorObject,
} from 'oxc-parser';

type BindingKind = 'escaping' | 'function' | 'local';

type FunctionNode = ArrowFunctionExpression | Function;

// A list of statements that a read, a write, and a call must share to count as running.
type StatementList = BlockStatement | Program | SwitchCase;

// A write to a binding, with what the flow needs to know about where it sits. `body` marks a loop
// head, which runs only for a read inside that loop's body. `suspended` marks a write after the
// enclosing function suspended, so a caller learns of it only when its promise settles.
interface Write {
  at: number;
  body: { end: number; start: number } | undefined;
  list: StatementList;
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

type Identifier = BindingIdentifier | IdentifierReference;

export interface ScopeFacts {
  assignExpression: (node: AssignmentExpression) => void;
  callExpression: (node: CallExpression) => void;
  callStatement: (node: ExpressionStatement) => void;
  declare: (declaration: VariableDeclaration) => void;
  enterConditional: () => void;
  enterFunction: (node: FunctionNode) => void;
  enterList: (node: StatementList) => void;
  enterLoop: (node: ForInStatement | ForOfStatement) => void;
  exit: () => void;
  exitConditional: () => void;
  exitList: () => void;
  exitLoop: () => void;
  suspend: () => void;
  candidateGlobalPathsOf: (node: Identifier) => string[];
  definiteGlobalPathOf: (node: Identifier) => string | undefined;
  kindOf: (node: Identifier) => BindingKind | undefined;
  pathOfValue: (node: Expression | null) => string | undefined;
}

// Reads `Date.now`, `Date['now']`, and `Date[`now`]` alike.
const staticKey = (computed: boolean, key: PropertyKey): string | undefined => {
  if (key.type === 'Identifier' && !computed) {
    return key.name;
  }

  if (key.type === 'TemplateLiteral' && key.expressions.length === 0) {
    return key.quasis[0]?.value.cooked ?? undefined;
  }

  return key.type === 'Literal' && typeof key.value === 'string' ? key.value : undefined;
};

export const propertyKey = ({ computed, property }: MemberExpression): string | undefined =>
  staticKey(computed, property);

const propertyPath = (path: string | undefined, key: string): string | undefined => {
  if (path === undefined) {
    return undefined;
  }

  return path === '' ? key : `${path}.${key}`;
};

// A pattern binds the property keys of its initializer, so the global path follows the keys, not
// the local names. An array element or a rest binding has no key, so its path is unknown.
const patternBindingPaths = (
  pattern: BindingPattern | BindingRestElement | ParamPattern | TSParameterProperty,
  path: string | undefined,
): { identifier: Identifier; path: string | undefined }[] => {
  switch (pattern.type) {
    case 'Identifier':
      return [{ identifier: pattern, path }];
    case 'ObjectPattern':
      return pattern.properties.flatMap((property) => {
        if (property.type === 'RestElement') {
          return patternBindingPaths(property.argument, undefined);
        }

        const key = staticKey(property.computed, property.key);
        const bindingPath = key === undefined ? undefined : propertyPath(path, key);

        return patternBindingPaths(property.value, bindingPath);
      });
    case 'ArrayPattern':
      return pattern.elements.flatMap((element) =>
        element === null ? [] : patternBindingPaths(element, undefined),
      );
    case 'AssignmentPattern':
      return patternBindingPaths(pattern.left, path);
    case 'RestElement':
      return patternBindingPaths(pattern.argument, undefined);
    case 'TSParameterProperty':
      return patternBindingPaths(pattern.parameter, path);

    default: {
      const unhandled: never = pattern;

      return unhandled;
    }
  }
};

// An assignment target binds a pattern the way a declaration does, so a destructuring target takes
// its global path from its key. A member target keeps no path.
const targetBindings = (
  target: AssignmentTarget,
  path: string | undefined,
): { identifier: Identifier; path: string | undefined }[] => {
  switch (target.type) {
    case 'Identifier':
      return [{ identifier: target, path }];
    case 'ObjectPattern':
    case 'ArrayPattern':
      return patternBindingPaths(target as BindingPattern, path);
    case 'MemberExpression':
      return [];
    case 'TSAsExpression':
    case 'TSNonNullExpression':
    case 'TSSatisfiesExpression':
    case 'TSTypeAssertion':
      return targetBindings(target.expression as AssignmentTarget, path);

    default: {
      const unhandled: never = target;

      return unhandled;
    }
  }
};

// A TypeScript-only wrapper is erased at compile time, so it does not change the value's kind.
const wrapperTypes = new Set([
  'ParenthesizedExpression',
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSTypeAssertion',
  'TSNonNullExpression',
]);

const isWrappedExpression = (node: Expression): node is Expression & { expression: Expression } =>
  wrapperTypes.has(node.type);

export const unwrapExpression = (node: Expression): Expression =>
  isWrappedExpression(node) ? unwrapExpression(node.expression) : node;

const isFunctionLiteral = (node: Expression): node is ArrowFunctionExpression | Function =>
  node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression';

const isFunctionExpression = (node: Expression | null): boolean => {
  if (node === null) {
    return false;
  }

  const value = unwrapExpression(node);

  return isFunctionLiteral(value) || value.type === 'ClassExpression';
};

const rootIdentifier = (node: Expression): Identifier | undefined => {
  const value = unwrapExpression(node);

  if (value.type === 'Identifier') {
    return value;
  }

  return value.type === 'MemberExpression' ? rootIdentifier(value.object) : undefined;
};

const globalObjects = new Set(['global', 'globalThis', 'process', 'self', 'window']);

// The names that hold the global object itself, unlike `process`, which is a value on it.
const globalObjectNames = new Set(['global', 'globalThis', 'self', 'window']);

const isShadowedName = (facts: ScopeFacts, identifier: Identifier): boolean =>
  facts.kindOf(identifier) !== undefined &&
  facts.definiteGlobalPathOf(identifier) !== identifier.name;

const isGlobalObjectRoot = (facts: ScopeFacts, identifier: Identifier): boolean =>
  !isShadowedName(facts, identifier) && globalObjects.has(identifier.name);

export const isEscapingObject = (facts: ScopeFacts, node: MemberExpression): boolean => {
  const identifier = rootIdentifier(node.object);

  if (identifier === undefined) {
    return false;
  }

  return facts.kindOf(identifier) === 'escaping' || isGlobalObjectRoot(facts, identifier);
};

export const isFunctionValue = (facts: ScopeFacts, node: Expression | null): boolean => {
  if (node === null) {
    return false;
  }

  if (isFunctionExpression(node)) {
    return true;
  }

  const value = unwrapExpression(node);

  return value.type === 'Identifier' && facts.kindOf(value) === 'function';
};

const scopeDepth = (scope: Scope): number => {
  let depth = 0;

  for (let current: Scope | null = scope; current !== null; current = current.upper) {
    if (current.type === ScopeType.function) {
      depth += 1;
    }
  }

  return depth;
};

// The scope manager types its nodes for the typescript-eslint AST, while oxc-parser builds the
// same tree with its own types.
const declaratorOf = (variable: Variable): VariableDeclarator | undefined => {
  const definition = variable.defs[0];

  return definition?.type === DefinitionType.Variable
    ? (definition.node as unknown as VariableDeclarator)
    : undefined;
};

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

const functionNodeOf = (variable: Variable): Function | undefined => {
  const definition = variable.defs[0];

  return definition?.type === DefinitionType.FunctionName
    ? (definition.node as unknown as Function)
    : undefined;
};

const definitionKinds = new Map<DefinitionType, BindingKind>([
  [DefinitionType.ImportBinding, 'escaping'],
  [DefinitionType.Parameter, 'escaping'],
  [DefinitionType.FunctionName, 'function'],
  [DefinitionType.ClassName, 'function'],
]);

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
  WhileStatement: facts.enterConditional,
  'WhileStatement:exit': facts.exitConditional,
});

// Reads the bindings from a real scope analysis, so a form the walk does not model, such as a
// catch parameter, a named function expression, or a hoisted `var`, still resolves to its binding.
export const createScopeFacts = (program: Program): ScopeFacts => {
  const manager = analyze(program as unknown as Parameters<typeof analyze>[0], {
    lib: [],
    sourceType: 'module',
  });

  const references = new Map<object, Reference>();
  const declarations = new Map<object, Variable>();

  for (const scope of manager.scopes) {
    for (const reference of scope.references) {
      references.set(reference.identifier, reference);
    }

    for (const variable of scope.variables) {
      for (const identifier of variable.identifiers) {
        declarations.set(identifier, variable);
      }
    }
  }

  const kinds = new Map<Variable, BindingKind>();
  const pendingKinds = new Set<Variable>();
  const loopKinds = new Map<Variable, BindingKind>();
  const paths = new Map<Variable, string | undefined>();
  const staticPaths = new Map<Variable, string | undefined>();
  const pendingPaths = new Set<Variable>();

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

  const variableOf = (node: Identifier): Variable | undefined => {
    const reference = references.get(node);

    if (reference === undefined || !reference.isValueReference) {
      return undefined;
    }

    const resolved = reference.resolved;

    if (resolved === null || resolved.scope === manager.globalScope) {
      return undefined;
    }

    return resolved;
  };

  const valueKind = (node: Expression): BindingKind => {
    const value = unwrapExpression(node);

    if (value.type === 'Identifier') {
      return facts.kindOf(value) ?? 'local';
    }

    if (value.type === 'MemberExpression') {
      return isEscapingObject(facts, value) ? 'escaping' : 'local';
    }

    return isFunctionExpression(value) ? 'function' : 'local';
  };

  // A pattern binds properties of the initializer, so only an escaping initializer passes its kind
  // on, such as `const { api } = request`.
  const patternKind = (node: Expression): BindingKind =>
    valueKind(node) === 'escaping' ? 'escaping' : 'local';

  const declaratorKind = (variable: Variable, declarator: VariableDeclarator): BindingKind => {
    const initializer = declarator.init;

    if (initializer === null) {
      return loopKinds.get(variable) ?? 'local';
    }

    if (declarator.id.type !== 'Identifier') {
      return patternKind(initializer);
    }

    return valueKind(initializer);
  };

  const computeKind = (variable: Variable): BindingKind => {
    const declarator = declaratorOf(variable);

    if (declarator !== undefined) {
      return declaratorKind(variable, declarator);
    }

    const definition = variable.defs[0];

    return definition === undefined ? 'local' : (definitionKinds.get(definition.type) ?? 'local');
  };

  const kindOfVariable = (variable: Variable): BindingKind => {
    const known = kinds.get(variable);

    if (known !== undefined) {
      return known;
    }

    if (pendingKinds.has(variable)) {
      return 'local';
    }

    pendingKinds.add(variable);

    const kind = computeKind(variable);

    pendingKinds.delete(variable);
    kinds.set(variable, kind);

    return kind;
  };

  // A plain identifier initializer carries its binding's kind, so an alias of an imported or
  // parameter object still escapes when a property of the alias is assigned. A member of an
  // escaping object carries the object's kind too, so `const api = request.api` still escapes.

  const kindOf = (node: Identifier): BindingKind | undefined => {
    const variable = variableOf(node);

    return variable === undefined ? undefined : kindOfVariable(variable);
  };

  const pathOfValue = (node: Expression | null): string | undefined => {
    if (node === null) {
      return undefined;
    }

    const value = unwrapExpression(node);

    if (value.type === 'Identifier') {
      if (facts.kindOf(value) !== undefined) {
        // A value that may hold a global keeps it, so a doubt reports rather than passes.
        return facts.candidateGlobalPathsOf(value)[0];
      }

      return globalObjectNames.has(value.name) ? '' : value.name;
    }

    if (value.type !== 'MemberExpression') {
      return undefined;
    }

    const parent = pathOfValue(value.object);
    const key = propertyKey(value);

    return key === undefined ? undefined : propertyPath(parent, key);
  };

  const computeStaticPath = (variable: Variable): string | undefined => {
    const declarator = declaratorOf(variable);

    if (declarator === undefined) {
      return undefined;
    }

    const { init } = declarator;

    if (init === null) {
      return undefined;
    }

    const path = pathOfValue(init);

    const binding = patternBindingPaths(declarator.id, path).find(
      (entry) => declarations.get(entry.identifier) === variable,
    );

    return binding?.path;
  };

  const staticPathOf = (variable: Variable): string | undefined => {
    if (staticPaths.has(variable)) {
      return staticPaths.get(variable);
    }

    if (pendingPaths.has(variable)) {
      return undefined;
    }

    pendingPaths.add(variable);

    const path = computeStaticPath(variable);

    pendingPaths.delete(variable);
    staticPaths.set(variable, path);

    return path;
  };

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
      list: currentList(),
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

  const isOuter = (variable: Variable, depth: number): boolean =>
    scopeDepth(variable.scope) < depth;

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
          list: currentList(),
          path: binding.path,
          suspended: frame.suspended,
          top: false,
        });
      }
    }

    loopRestores.push(restores);
  };

  const exitLoop = (): void => {
    const frame = currentFrame();

    for (const [variable, previous] of loopRestores.pop() ?? []) {
      if (previous === undefined) {
        frame.heads.delete(variable);
      } else {
        frame.heads.set(variable, previous);
      }
    }

    conditionalDepth -= 1;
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

  // A call that is not a call statement clears nothing, so every value its function may write only
  // adds a possible global.
  const addEffectValues = (effect: FunctionEffect): void => {
    for (const [target, path] of effect.definite) {
      addPossible(target, path);
    }

    for (const [target, path] of effect.settled) {
      addPossible(target, path);
    }

    for (const [target, globals] of effect.possible) {
      for (const path of globals) {
        addPossible(target, path);
      }
    }
  };

  // A call statement runs its function's writes. Only a statement that runs unconditionally makes
  // them definite, and only an awaited call completes a write that ran after the function suspended.
  const applyStatementEffect = (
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
        applyDefinite(target, path, at, suspended);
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

  // A call's suspension is the frame's state when the callee starts: its arguments have run, and the
  // statement's own await has not suspended the frame yet.
  const callSuspension = new Map<CallExpression, boolean>();

  // A call runs its function's writes. Only a call statement that runs unconditionally makes them
  // definite; any other call can add a global value and clears nothing.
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

    applyStatementEffect(effect, definite, definite && statement.awaited, suspended, node.start);
  };

  const callExpression = (node: CallExpression): void => {
    callSuspension.set(node, currentFrame().suspended);

    const effect = effectOfCall(node);

    if (effect !== undefined) {
      addEffectValues(effect);
    }
  };

  const facts: ScopeFacts = {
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
    kindOf,
    pathOfValue,
    suspend,
  };

  return facts;
};

export const globalRootName = (facts: ScopeFacts, node: Expression): string | undefined => {
  const identifier = rootIdentifier(node);

  return identifier !== undefined && isGlobalObjectRoot(facts, identifier)
    ? identifier.name
    : undefined;
};
