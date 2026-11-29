import { posix } from 'node:path';

import { parseSync, Visitor } from 'oxc-parser';
import type {
  ArrowFunctionExpression,
  CallExpression,
  Function,
  MemberExpression,
  ModuleDeclaration,
  NewExpression,
  VisitorObject,
} from 'oxc-parser';

import { pureLibraries } from './pureModuleRegistry.js';
import {
  createBindingScopes,
  declareFunctions,
  declareVariables,
  enterBlockScope,
  enterFunctionScope,
  globalRootName,
  importedBindings,
  isEscapingObject,
  isFunctionValue,
  isShadowedName,
} from './pureModuleScopes.js';
import type { BindingScopes } from './pureModuleScopes.js';

const effectMembers = new Set([
  'Date.now',
  'Math.random',
  'crypto.getRandomValues',
  'crypto.randomUUID',
  'performance.now',
  'process.env',
]);

// Reads `Date.now` and `Date['now']` alike.
export const propertyKey = ({ computed, property }: MemberExpression): string | undefined => {
  if (property.type === 'Identifier' && !computed) {
    return property.name;
  }

  if (property.type === 'TemplateLiteral' && property.expressions.length === 0) {
    return property.quasis[0]?.value.cooked ?? undefined;
  }

  return property.type === 'Literal' && typeof property.value === 'string'
    ? property.value
    : undefined;
};

export const memberName = (node: MemberExpression): string | undefined => {
  const key = propertyKey(node);

  if (key === undefined || key.includes('.')) {
    return undefined;
  }

  if (node.object.type === 'Identifier') {
    return `${node.object.name}.${key}`;
  }

  if (node.object.type !== 'MemberExpression') {
    return undefined;
  }

  const path = memberName(node.object);

  return path === undefined ? undefined : `${path}.${key}`;
};

// Only a top-level `import type` or `export type` is erased. Under `verbatimModuleSyntax`, a
// declaration whose specifiers all carry an inline `type` marker still loads the module for its side
// effects, so it must be judged as a runtime import.
const isTypeOnly = (node: ModuleDeclaration) => {
  const typeImport = 'importKind' in node && node.importKind === 'type';
  const typeExport = 'exportKind' in node && node.exportKind === 'type';

  return typeImport || typeExport;
};

export const findingLines = (found: string[]): number[] =>
  found.map((finding) => Number(finding.split(':')[1]));

const isPureLibrary = (path: string, specifier: string) =>
  pureLibraries[path]?.includes(specifier) ?? false;

const checkImport = (
  path: string,
  registry: readonly string[],
  node: ModuleDeclaration,
  at: (offset: number, what: string) => void,
): void => {
  const specifier = 'source' in node ? node.source?.value : undefined;

  if (specifier === undefined || isTypeOnly(node)) {
    return;
  }

  if (isPureLibrary(path, specifier)) {
    return;
  }

  if (!specifier.startsWith('.')) {
    at(node.start, `runtime import of ${specifier}`);

    return;
  }

  const target = posix.join(posix.dirname(path), specifier).replace(/\.js$/, '.ts');

  if (!registry.includes(target)) {
    at(node.start, `runtime import of ${specifier}`);
  }
};

// A global call reads the clock, escapes the module, or schedules work outside the decision.
const effectCalls: ReadonlySet<string> = new Set([
  'Date',
  'fetch',
  'require',
  'setInterval',
  'setTimeout',
]);

const globalMemberName = (bindings: BindingScopes, node: MemberExpression): string | undefined => {
  const root = globalRootName(bindings, node);
  const path = memberName(node);

  return root === undefined || path === undefined ? undefined : path.slice(root.length + 1);
};

const memberCallProblem = (bindings: BindingScopes, node: MemberExpression): string | undefined => {
  const member = globalMemberName(bindings, node);

  return member !== undefined && effectCalls.has(member) ? `${member}()` : undefined;
};

const callProblem = (bindings: BindingScopes, node: CallExpression): string | undefined => {
  if (node.callee.type === 'Identifier') {
    const callee = node.callee.name;

    if (bindings.kindOf(callee) === 'function') {
      return undefined;
    }

    return effectCalls.has(callee) ? `${callee}()` : undefined;
  }

  return node.callee.type === 'MemberExpression'
    ? memberCallProblem(bindings, node.callee)
    : undefined;
};

const isCurrentDate = (node: NewExpression): boolean =>
  node.callee.type === 'Identifier' && node.callee.name === 'Date' && node.arguments.length === 0;

// The read path matches a dotted path from an identifier root, so the root must name the global
// rather than a binding the module declares.
const bareEffectName = (bindings: BindingScopes, node: MemberExpression): string | undefined => {
  const name = memberName(node);
  const shadowed = node.object.type === 'Identifier' && isShadowedName(bindings, node.object.name);

  return name !== undefined && !shadowed && effectMembers.has(name) ? name : undefined;
};

const globalEffectName = (bindings: BindingScopes, node: MemberExpression): string | undefined => {
  const member = globalMemberName(bindings, node);

  return member !== undefined && effectMembers.has(member) ? member : undefined;
};

const memberEffectName = (bindings: BindingScopes, node: MemberExpression): string | undefined =>
  bareEffectName(bindings, node) ?? globalEffectName(bindings, node);

const effectVisitors = (
  bindings: BindingScopes,
  at: (offset: number, what: string) => void,
): VisitorObject => ({
  AssignmentExpression: (node) => {
    // A function assigned to a property of a parameter, an imported binding, or a global escapes
    // the module, so the rule counts it as an effect.
    const escapes = node.left.type === 'MemberExpression' && isEscapingObject(bindings, node.left);

    if (escapes && isFunctionValue(bindings, node.right)) {
      at(node.start, 'assigns a function or class to a property');
    }
  },
  CallExpression: (node) => {
    const problem = callProblem(bindings, node);

    if (problem !== undefined) {
      at(node.start, problem);
    }
  },
  NewExpression: (node) => {
    if (isCurrentDate(node)) {
      at(node.start, 'new Date()');
    }
  },
  MemberExpression: (node) => {
    const name = memberEffectName(bindings, node);

    if (name !== undefined) {
      at(node.start, name);
    }
  },
});

// Lists each runtime import outside the registry, dynamic load, and effect in a registered module.
export const impurities = (path: string, source: string, registry: readonly string[]): string[] => {
  const found: string[] = [];
  const program = parseSync(path, source).program;
  const bindings = createBindingScopes();

  const at = (offset: number, what: string) => {
    const lineNumber = source.slice(0, offset).split('\n').length;

    return found.push(`${path}:${lineNumber}: ${what}`);
  };

  for (const name of importedBindings(program)) {
    bindings.declare(name, 'escaping');
  }

  declareFunctions(bindings, program.body);

  const enterFunction = (node: Function | ArrowFunctionExpression): void => {
    enterFunctionScope(bindings, node);
  };

  new Visitor({
    FunctionDeclaration: enterFunction,
    'FunctionDeclaration:exit': bindings.exit,
    FunctionExpression: enterFunction,
    'FunctionExpression:exit': bindings.exit,
    TSDeclareFunction: enterFunction,
    'TSDeclareFunction:exit': bindings.exit,
    TSEmptyBodyFunctionExpression: enterFunction,
    'TSEmptyBodyFunctionExpression:exit': bindings.exit,
    ArrowFunctionExpression: enterFunction,
    'ArrowFunctionExpression:exit': bindings.exit,
    BlockStatement: (node) => {
      enterBlockScope(bindings, node);
    },
    'BlockStatement:exit': bindings.exit,
    VariableDeclaration: (node) => {
      declareVariables(bindings, node);
    },
    ForOfStatement: (node) => {
      bindings.enter(false);

      const iterable = node.left.type === 'VariableDeclaration' ? node.right : null;

      bindings.setLoopIterable(iterable);
    },
    'ForOfStatement:exit': bindings.exit,
    ForInStatement: () => {
      bindings.enter(false);
    },
    'ForInStatement:exit': bindings.exit,
    SwitchStatement: (node) => {
      // The switch body is one lexical block, so a class or function declared in a case is visible
      // in the other cases but not after the switch.
      bindings.enter(false);

      for (const switchCase of node.cases) {
        declareFunctions(bindings, switchCase.consequent);
      }
    },
    'SwitchStatement:exit': bindings.exit,
    StaticBlock: (node) => {
      bindings.enter(true);
      declareFunctions(bindings, node.body);
    },
    'StaticBlock:exit': bindings.exit,
    ImportDeclaration: (node) => {
      checkImport(path, registry, node, at);
    },
    ExportNamedDeclaration: (node) => {
      checkImport(path, registry, node, at);
    },
    ExportAllDeclaration: (node) => {
      checkImport(path, registry, node, at);
    },
    ImportExpression: (node) => at(node.start, 'dynamic import'),
    ...effectVisitors(bindings, at),
  }).visit(program);

  return found;
};
