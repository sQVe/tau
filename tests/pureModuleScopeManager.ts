import { DefinitionType, ScopeType, analyze } from '@typescript-eslint/scope-manager';
import type { Reference, Scope, Variable } from '@typescript-eslint/scope-manager';
import type { Function, Program, VariableDeclarator } from 'oxc-parser';

import type { BindingKind, Identifier } from './pureModuleBindingFacts.js';

export interface ScopeVariables {
  declarations: Map<object, Variable>;
  variableOf: (node: Identifier) => Variable | undefined;
}

// Reads the bindings from a real scope analysis, so a form the walk does not model, such as a
// catch parameter, a named function expression, or a hoisted `var`, still resolves to its binding.
export const createScopeVariables = (program: Program): ScopeVariables => {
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

  return { declarations, variableOf };
};

export const scopeDepth = (scope: Scope): number => {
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
export const declaratorOf = (variable: Variable): VariableDeclarator | undefined => {
  const definition = variable.defs[0];

  return definition?.type === DefinitionType.Variable
    ? (definition.node as unknown as VariableDeclarator)
    : undefined;
};

export const functionNodeOf = (variable: Variable): Function | undefined => {
  const definition = variable.defs[0];

  return definition?.type === DefinitionType.FunctionName
    ? (definition.node as unknown as Function)
    : undefined;
};

export const definitionKinds = new Map<DefinitionType, BindingKind>([
  [DefinitionType.ImportBinding, 'escaping'],
  [DefinitionType.Parameter, 'escaping'],
  [DefinitionType.FunctionName, 'function'],
  [DefinitionType.ClassName, 'function'],
]);
