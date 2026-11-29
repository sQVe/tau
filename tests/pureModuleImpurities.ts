import { posix } from 'node:path';

import { parseSync, Visitor } from 'oxc-parser';
import type {
  CallExpression,
  IdentifierReference,
  MemberExpression,
  ModuleDeclaration,
  NewExpression,
  VisitorObject,
} from 'oxc-parser';

import { pureLibraries } from './pureModuleRegistry.js';
import {
  createScopeFacts,
  flowVisitors,
  globalRootName,
  isEscapingObject,
  isFunctionValue,
  propertyKey,
  unwrapExpression,
} from './pureModuleScopes.js';
import type { ScopeFacts } from './pureModuleScopes.js';

const effectMembers = new Set([
  'Date.now',
  'Math.random',
  'crypto.getRandomValues',
  'crypto.randomUUID',
  'performance.now',
  'process.env',
]);

export const memberName = (node: MemberExpression): string | undefined => {
  const key = propertyKey(node);
  const object = unwrapExpression(node.object);

  if (key === undefined || key.includes('.')) {
    return undefined;
  }

  if (object.type === 'Identifier') {
    return `${object.name}.${key}`;
  }

  if (object.type !== 'MemberExpression') {
    return undefined;
  }

  const path = memberName(object);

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

// A declared binding contributes every global path its value may hold, and an undeclared name is
// the global itself.
const globalNamesOf = (facts: ScopeFacts, node: IdentifierReference): string[] =>
  facts.kindOf(node) === undefined ? [node.name] : facts.globalPathsOf(node);

const globalMemberName = (facts: ScopeFacts, node: MemberExpression): string | undefined => {
  const root = globalRootName(facts, node);
  const path = memberName(node);

  return root === undefined || path === undefined ? undefined : path.slice(root.length + 1);
};

const memberCallProblem = (facts: ScopeFacts, node: MemberExpression): string | undefined => {
  const member = globalMemberName(facts, node);

  return member !== undefined && effectCalls.has(member) ? `${member}()` : undefined;
};

const callProblem = (facts: ScopeFacts, node: CallExpression): string | undefined => {
  const callee = unwrapExpression(node.callee);

  if (callee.type === 'Identifier') {
    const name = globalNamesOf(facts, callee).find((candidate) => effectCalls.has(candidate));

    return name === undefined ? undefined : `${name}()`;
  }

  return callee.type === 'MemberExpression' ? memberCallProblem(facts, callee) : undefined;
};

const isCurrentDate = (facts: ScopeFacts, node: NewExpression): boolean => {
  const callee = unwrapExpression(node.callee);

  return (
    callee.type === 'Identifier' &&
    globalNamesOf(facts, callee).includes('Date') &&
    node.arguments.length === 0
  );
};

const effectName = (name: string | undefined): string | undefined =>
  name !== undefined && effectMembers.has(name) ? name : undefined;

const objectGlobalNames = (facts: ScopeFacts, node: MemberExpression): string[] => {
  const object = unwrapExpression(node.object);

  return object.type === 'Identifier' ? globalNamesOf(facts, object) : [];
};

const bareEffectNames = (facts: ScopeFacts, node: MemberExpression): string[] => {
  const key = propertyKey(node);

  if (key === undefined) {
    return [];
  }

  return objectGlobalNames(facts, node).flatMap((object) => {
    const name = effectName(`${object}.${key}`);

    return name === undefined ? [] : [name];
  });
};

const globalEffectName = (facts: ScopeFacts, node: MemberExpression): string | undefined =>
  effectName(globalMemberName(facts, node));

const memberEffectNames = (facts: ScopeFacts, node: MemberExpression): string[] => {
  const names = new Set(bareEffectNames(facts, node));
  const global = globalEffectName(facts, node);

  if (global !== undefined) {
    names.add(global);
  }

  return [...names];
};

const effectVisitors = (
  facts: ScopeFacts,
  at: (offset: number, what: string) => void,
): VisitorObject => ({
  AssignmentExpression: (node) => {
    // A function assigned to a property of a parameter, an imported binding, or a global escapes
    // the module, so the rule counts it as an effect.
    const escapes = node.left.type === 'MemberExpression' && isEscapingObject(facts, node.left);

    if (escapes && isFunctionValue(facts, node.right)) {
      at(node.start, 'assigns a function or class to a property');
    }

    if (node.left.type === 'MemberExpression') {
      return;
    }

    const assigned = node.operator === '=' ? facts.pathOfValue(node.right) : undefined;

    facts.assignPattern(node.left, assigned);
  },
  CallExpression: (node) => {
    const problem = callProblem(facts, node);

    if (problem !== undefined) {
      at(node.start, problem);
    }
  },
  NewExpression: (node) => {
    if (isCurrentDate(facts, node)) {
      at(node.start, 'new Date()');
    }
  },
  MemberExpression: (node) => {
    for (const name of memberEffectNames(facts, node)) {
      at(node.start, name);
    }
  },
});

// Lists each runtime import outside the registry, dynamic load, and effect in a registered module.
export const impurities = (path: string, source: string, registry: readonly string[]): string[] => {
  const found: string[] = [];
  const program = parseSync(path, source, { range: true }).program;
  const facts = createScopeFacts(program);

  const at = (offset: number, what: string) => {
    const lineNumber = source.slice(0, offset).split('\n').length;

    return found.push(`${path}:${lineNumber}: ${what}`);
  };

  new Visitor({
    ...flowVisitors(facts),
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
    ...effectVisitors(facts, at),
  }).visit(program);

  return found;
};
