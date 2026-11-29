import type { Variable } from '@typescript-eslint/scope-manager';
import type {
  ArrowFunctionExpression,
  AssignmentExpression,
  AssignmentTarget,
  BindingIdentifier,
  BindingPattern,
  BindingRestElement,
  BlockStatement,
  CallExpression,
  Expression,
  ExpressionStatement,
  ForInStatement,
  ForOfStatement,
  Function,
  IdentifierReference,
  MemberExpression,
  ParamPattern,
  Program,
  PropertyKey,
  SwitchCase,
  TSParameterProperty,
  VariableDeclaration,
  VariableDeclarator,
} from 'oxc-parser';

import { declaratorOf, definitionKinds } from './pureModuleScopeManager.js';
import type { ScopeVariables } from './pureModuleScopeManager.js';

export type BindingKind = 'escaping' | 'function' | 'local';

export type FunctionNode = ArrowFunctionExpression | Function;

export type Identifier = BindingIdentifier | IdentifierReference;

// A list of statements that a read, a write, and a call must share to count as running.
export type StatementList = BlockStatement | Program | SwitchCase;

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
  exitLoop: (node: ForInStatement | ForOfStatement) => void;
  suspend: () => void;
  suspendDeclaration: (declaration: VariableDeclaration) => void;
  candidateGlobalPathsOf: (node: Identifier) => string[];
  definiteGlobalPathOf: (node: Identifier) => string | undefined;
  kindOf: (node: Identifier) => BindingKind | undefined;
  pathOfValue: (node: Expression | null) => string | undefined;
}

export interface BindingFacts {
  kindOf: (node: Identifier) => BindingKind | undefined;
  loopKinds: Map<Variable, BindingKind>;
  pathOfValue: (node: Expression | null) => string | undefined;
  paths: Map<Variable, string | undefined>;
  patternKind: (node: Expression) => BindingKind;
  staticPathOf: (variable: Variable) => string | undefined;
  valueKind: (node: Expression) => BindingKind;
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
export const patternBindingPaths = (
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
export const targetBindings = (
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

export const isFunctionLiteral = (node: Expression): node is ArrowFunctionExpression | Function =>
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

export const globalRootName = (facts: ScopeFacts, node: Expression): string | undefined => {
  const identifier = rootIdentifier(node);

  return identifier !== undefined && isGlobalObjectRoot(facts, identifier)
    ? identifier.name
    : undefined;
};

export const createBindingFacts = (variables: ScopeVariables, facts: ScopeFacts): BindingFacts => {
  const { declarations, variableOf } = variables;

  const kinds = new Map<Variable, BindingKind>();
  const pendingKinds = new Set<Variable>();
  const loopKinds = new Map<Variable, BindingKind>();
  const paths = new Map<Variable, string | undefined>();
  const staticPaths = new Map<Variable, string | undefined>();
  const pendingPaths = new Set<Variable>();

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

  return { kindOf, loopKinds, pathOfValue, paths, patternKind, staticPathOf, valueKind };
};
