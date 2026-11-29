import type {
  ArrowFunctionExpression,
  BindingPattern,
  BindingRestElement,
  BlockStatement,
  Expression,
  Function,
  MemberExpression,
  ParamPattern,
  Program,
  PropertyKey,
  Statement,
  TSParameterProperty,
  VariableDeclaration,
} from 'oxc-parser';

type BindingKind = 'escaping' | 'function' | 'local';

interface Binding extends DeclaredBinding {
  depth: number;
}

interface DeclaredBinding {
  globalPath: string | undefined;
  kind: BindingKind;
}

interface BindingScope {
  bindings: Map<string, Binding>;
  deferred: boolean;
  functionScope: boolean;
  // A path an assignment gave an outer binding inside this scope, which ends with the scope.
  overrides: Map<Binding, string | undefined>;
}

interface WrappedExpression {
  readonly expression: Expression;
}

export interface BindingScopes {
  declare: (name: string, kind: BindingKind) => void;
  declareBinding: (name: string, binding: DeclaredBinding, functionScope: boolean) => void;
  enter: (functionScope: boolean, deferred?: boolean) => void;
  exit: () => void;
  globalPathOf: (name: string) => string | undefined;
  kindOf: (name: string) => BindingKind | undefined;
  setGlobalPath: (name: string, globalPath: string | undefined) => void;
  setLoopIterable: (node: Expression | null) => void;
  takeLoopIterable: () => Expression | null;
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
): { name: string; path: string | undefined }[] => {
  switch (pattern.type) {
    case 'Identifier':
      return [{ name: pattern.name, path }];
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

const bindingNames = (
  pattern: BindingPattern | BindingRestElement | ParamPattern | TSParameterProperty,
): string[] => patternBindingPaths(pattern, undefined).map((binding) => binding.name);

export const importedBindings = (program: Program): Set<string> =>
  new Set(
    program.body.flatMap((node) => {
      if (node.type !== 'ImportDeclaration') {
        return [];
      }

      return node.specifiers.map((specifier) => specifier.local.name);
    }),
  );

export const createBindingScopes = (): BindingScopes => {
  const scopes: BindingScope[] = [
    { bindings: new Map(), deferred: false, functionScope: true, overrides: new Map() },
  ];

  let functionDepth = 0;
  let loopIterable: Expression | null = null;

  const currentScope = (): BindingScope => {
    const scope = scopes.at(-1);

    if (scope === undefined) {
      throw new Error('the binding scope stack is empty');
    }

    return scope;
  };

  const nearestFunctionScope = (): BindingScope => {
    const scope = scopes.findLast((candidate) => candidate.functionScope);

    if (scope === undefined) {
      throw new Error('a var has no enclosing function scope');
    }

    return scope;
  };

  const nearestDeferredScope = (): BindingScope => {
    const scope = scopes.findLast((candidate) => candidate.deferred);

    if (scope === undefined) {
      throw new Error('an assignment has no enclosing function scope');
    }

    return scope;
  };

  const declareBinding = (name: string, binding: DeclaredBinding, functionScope: boolean): void => {
    const scope = functionScope ? nearestFunctionScope() : currentScope();

    scope.bindings.set(name, { ...binding, depth: functionDepth });
  };

  const declare = (name: string, kind: BindingKind): void => {
    declareBinding(name, { globalPath: undefined, kind }, false);
  };

  // A scope that runs later, such as a function body, cannot change the value a binding holds now,
  // unlike a block that runs in place.
  const enter = (functionScope: boolean, deferred = functionScope): void => {
    scopes.push({ bindings: new Map(), deferred, functionScope, overrides: new Map() });

    if (deferred) {
      functionDepth += 1;
    }
  };

  const exit = (): void => {
    if (scopes.length === 1) {
      throw new Error('the binding scope stack would empty');
    }

    const scope = scopes.pop();

    if (scope?.deferred === true) {
      functionDepth -= 1;
    }
  };

  // The innermost binding wins, so a local that shadows an import or a parameter does not escape.
  const bindingOf = (name: string): Binding | undefined => {
    for (const scope of scopes.toReversed()) {
      const binding = scope.bindings.get(name);

      if (binding !== undefined) {
        return binding;
      }
    }

    return undefined;
  };

  const kindOf = (name: string): BindingKind | undefined => bindingOf(name)?.kind;

  const globalPathOf = (name: string): string | undefined => {
    const binding = bindingOf(name);

    if (binding === undefined) {
      return undefined;
    }

    for (const scope of scopes.toReversed()) {
      if (scope.overrides.has(binding)) {
        return scope.overrides.get(binding);
      }
    }

    return binding.globalPath;
  };

  // A function that runs later, or never, cannot change the value a binding holds now. Its own
  // assignment still holds for a read inside it, so the path ends with the function.
  const setGlobalPath = (name: string, globalPath: string | undefined): void => {
    const binding = bindingOf(name);

    if (binding === undefined) {
      return;
    }

    if (binding.depth === functionDepth) {
      binding.globalPath = globalPath;

      return;
    }

    nearestDeferredScope().overrides.set(binding, globalPath);
  };

  // A `for...of`/`for...in` head declares its binding from the iterable, so the kind is set just
  // before the head's declaration is read.
  const setLoopIterable = (node: Expression | null): void => {
    loopIterable = node;
  };

  const takeLoopIterable = (): Expression | null => {
    const node = loopIterable;

    loopIterable = null;

    return node;
  };

  return {
    declare,
    declareBinding,
    enter,
    exit,
    globalPathOf,
    kindOf,
    setGlobalPath,
    setLoopIterable,
    takeLoopIterable,
  };
};

// A TypeScript-only wrapper is erased at compile time, so it does not change the value's kind.
const wrapperTypes = new Set([
  'ParenthesizedExpression',
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSTypeAssertion',
  'TSNonNullExpression',
]);

const isWrappedExpression = (node: Expression): node is Expression & WrappedExpression =>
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

// The declaration a statement carries, whether or not it is exported.
const declaredStatement = (statement: Statement) => {
  const isExport =
    statement.type === 'ExportNamedDeclaration' || statement.type === 'ExportDefaultDeclaration';

  return isExport ? statement.declaration : statement;
};

// A function or class declaration is hoisted to the top of its scope for this rule, so a later
// assignment still sees it. The rule is call-agnostic, so it does not model the class TDZ.
const declarationNames = (statements: readonly Statement[]): string[] =>
  statements.flatMap((statement) => {
    const declaration = declaredStatement(statement);

    const isNamedDeclaration =
      declaration?.type === 'FunctionDeclaration' || declaration?.type === 'ClassDeclaration';

    if (isNamedDeclaration && declaration.id !== null) {
      return [declaration.id.name];
    }

    return [];
  });

// A function-valued variable is also known at scope entry, so a closure declared before it still
// reports the escape.
const variableFunctionNames = (statements: readonly Statement[]): string[] =>
  statements.flatMap((statement) => {
    const declaration = declaredStatement(statement);

    if (declaration?.type !== 'VariableDeclaration') {
      return [];
    }

    return declaration.declarations.flatMap((declarator) =>
      declarator.id.type === 'Identifier' && isFunctionExpression(declarator.init)
        ? [declarator.id.name]
        : [],
    );
  });

export const declareFunctions = (
  bindings: BindingScopes,
  statements: readonly Statement[],
): void => {
  for (const name of [...declarationNames(statements), ...variableFunctionNames(statements)]) {
    bindings.declare(name, 'function');
  }
};

const globalObjects = new Set(['global', 'globalThis', 'process', 'self', 'window']);

// The names that hold the global object itself, unlike `process`, which is a value on it.
const globalObjectNames = new Set(['global', 'globalThis', 'self', 'window']);

const rootName = (node: Expression): string | undefined => {
  const value = unwrapExpression(node);

  if (value.type === 'Identifier') {
    return value.name;
  }

  return value.type === 'MemberExpression' ? rootName(value.object) : undefined;
};

const isShadowedName = (bindings: BindingScopes, name: string): boolean =>
  bindings.kindOf(name) !== undefined && bindings.globalPathOf(name) !== name;

const isGlobalObjectRoot = (bindings: BindingScopes, name: string | undefined): name is string =>
  name !== undefined && !isShadowedName(bindings, name) && globalObjects.has(name);

// The global object itself is the empty path, so `globalThis.process` names the path `process`.
const globalPathOfNode = (bindings: BindingScopes, node: Expression | null): string | undefined => {
  if (node === null) {
    return undefined;
  }

  const value = unwrapExpression(node);

  if (value.type === 'Identifier') {
    if (bindings.kindOf(value.name) !== undefined) {
      return bindings.globalPathOf(value.name);
    }

    return globalObjectNames.has(value.name) ? '' : value.name;
  }

  if (value.type !== 'MemberExpression') {
    return undefined;
  }

  const parent = globalPathOfNode(bindings, value.object);
  const key = propertyKey(value);

  if (key === undefined) {
    return undefined;
  }

  return propertyPath(parent, key);
};

// An assignment replaces the value a binding holds, so its global path follows the right side.
export const assignGlobalPath = (
  bindings: BindingScopes,
  name: string,
  value: Expression,
): void => {
  bindings.setGlobalPath(name, globalPathOfNode(bindings, value));
};

export const globalRootName = (bindings: BindingScopes, node: Expression): string | undefined => {
  const name = rootName(node);

  return isGlobalObjectRoot(bindings, name) ? name : undefined;
};

export const isEscapingObject = (bindings: BindingScopes, node: MemberExpression): boolean => {
  const name = rootName(node.object);
  const escapes = name !== undefined && bindings.kindOf(name) === 'escaping';

  return escapes || isGlobalObjectRoot(bindings, name);
};

export const isFunctionValue = (bindings: BindingScopes, node: Expression | null): boolean => {
  if (node === null) {
    return false;
  }

  if (isFunctionExpression(node)) {
    return true;
  }

  const value = unwrapExpression(node);

  return value.type === 'Identifier' && bindings.kindOf(value.name) === 'function';
};

// A plain identifier initializer carries its binding's kind, so an alias of an imported or parameter
// object still escapes when a property of the alias is assigned. A member of an escaping object
// carries the object's kind too, so `const api = request.api` still escapes. A TypeScript-only
// wrapper is erased, so it does not change the kind.
const isEscapingAlias = (bindings: BindingScopes, node: Expression | null): boolean => {
  if (node === null) {
    return false;
  }

  const value = unwrapExpression(node);

  if (value.type === 'MemberExpression') {
    return isEscapingObject(bindings, value);
  }

  return value.type === 'Identifier' && bindings.kindOf(value.name) === 'escaping';
};

const aliasKind = (bindings: BindingScopes, node: Expression | null): BindingKind => {
  if (isFunctionValue(bindings, node)) {
    return 'function';
  }

  return isEscapingAlias(bindings, node) ? 'escaping' : 'local';
};

export const enterFunctionScope = (
  bindings: BindingScopes,
  node: Function | ArrowFunctionExpression,
): void => {
  bindings.enter(true);

  for (const name of node.params.flatMap(bindingNames)) {
    bindings.declare(name, 'escaping');
  }
};

export const enterBlockScope = (bindings: BindingScopes, node: BlockStatement): void => {
  bindings.enter(false);
  declareFunctions(bindings, node.body);
};

export const declareVariables = (bindings: BindingScopes, node: VariableDeclaration): void => {
  const functionScope = node.kind === 'var';

  for (const declarator of node.declarations) {
    const initializer = declarator.init ?? bindings.takeLoopIterable();

    // A pattern binds properties of the initializer, such as a number from a function's `length`.
    // Only an escaping initializer passes its kind on, so `const { api } = request` still escapes.
    const patternKind = isEscapingAlias(bindings, initializer) ? 'escaping' : 'local';

    const kind =
      declarator.id.type === 'Identifier' ? aliasKind(bindings, initializer) : patternKind;

    const path = globalPathOfNode(bindings, declarator.init);

    for (const binding of patternBindingPaths(declarator.id, path)) {
      bindings.declareBinding(binding.name, { globalPath: binding.path, kind }, functionScope);
    }
  }
};
