import { DefinitionType, ScopeType, analyze } from '@typescript-eslint/scope-manager';
import type { Reference, Scope, Variable } from '@typescript-eslint/scope-manager';
import type {
  BindingIdentifier,
  BindingPattern,
  BindingRestElement,
  Expression,
  ForOfStatement,
  IdentifierReference,
  MemberExpression,
  ParamPattern,
  Program,
  PropertyKey,
  TSParameterProperty,
  VariableDeclaration,
  VariableDeclarator,
} from 'oxc-parser';

type BindingKind = 'escaping' | 'function' | 'local';

export type Identifier = BindingIdentifier | IdentifierReference;

export interface ScopeFacts {
  declare: (declaration: VariableDeclaration) => void;
  declareLoop: (node: ForOfStatement) => void;
  enterFunction: () => void;
  exit: () => void;
  globalPathOf: (node: Identifier) => string | undefined;
  kindOf: (node: Identifier) => BindingKind | undefined;
  pathOfValue: (node: Expression | null) => string | undefined;
  setGlobalPath: (node: Identifier, path: string | undefined) => void;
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

const isFunctionExpression = (node: Expression | null): boolean => {
  if (node === null) {
    return false;
  }

  const value = unwrapExpression(node);

  return (
    value.type === 'ArrowFunctionExpression' ||
    value.type === 'FunctionExpression' ||
    value.type === 'ClassExpression'
  );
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
  facts.kindOf(identifier) !== undefined && facts.globalPathOf(identifier) !== identifier.name;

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

const definitionKinds = new Map<DefinitionType, BindingKind>([
  [DefinitionType.ImportBinding, 'escaping'],
  [DefinitionType.Parameter, 'escaping'],
  [DefinitionType.FunctionName, 'function'],
  [DefinitionType.ClassName, 'function'],
]);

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
  // changes a binding declared outside it only until that function returns.
  const scopes: Map<Variable, string | undefined>[] = [new Map<Variable, string | undefined>()];
  let functionDepth = 0;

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
        return facts.globalPathOf(value);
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

  const pathOfVariable = (variable: Variable): string | undefined => {
    for (const overrides of scopes.toReversed()) {
      if (overrides.has(variable)) {
        return overrides.get(variable);
      }
    }

    if (paths.has(variable)) {
      return paths.get(variable);
    }

    return staticPathOf(variable);
  };

  // A read may come before the declaration that sets the path, such as a hoisted `var`, so the
  // path falls back to the value the declarator starts with.

  const globalPathOf = (node: Identifier): string | undefined => {
    const variable = variableOf(node);

    return variable === undefined ? undefined : pathOfVariable(variable);
  };

  const declare = (node: VariableDeclaration): void => {
    for (const declarator of node.declarations) {
      const path = pathOfValue(declarator.init);

      for (const binding of patternBindingPaths(declarator.id, path)) {
        const variable = declarations.get(binding.identifier);

        if (variable !== undefined) {
          paths.set(variable, binding.path);
        }
      }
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

    if (scopeDepth(variable.scope) === functionDepth) {
      paths.set(variable, path);

      return;
    }

    const overrides = scopes.at(-1);

    if (overrides === undefined) {
      throw new Error('an assignment has no enclosing function scope');
    }

    overrides.set(variable, path);
  };

  const enterFunction = (): void => {
    scopes.push(new Map());
    functionDepth += 1;
  };

  const exit = (): void => {
    if (scopes.length === 1) {
      throw new Error('the binding scope stack would empty');
    }

    scopes.pop();
    functionDepth -= 1;
  };

  const facts: ScopeFacts = {
    declare,
    declareLoop,
    enterFunction,
    exit,
    globalPathOf,
    kindOf,
    pathOfValue,
    setGlobalPath,
  };

  return facts;
};

// An assignment replaces the value a binding holds, so its global path follows the right side.
export const assignGlobalPath = (
  facts: ScopeFacts,
  target: Identifier,
  value: Expression,
): void => {
  facts.setGlobalPath(target, facts.pathOfValue(value));
};

export const globalRootName = (facts: ScopeFacts, node: Expression): string | undefined => {
  const identifier = rootIdentifier(node);

  return identifier !== undefined && isGlobalObjectRoot(facts, identifier)
    ? identifier.name
    : undefined;
};
