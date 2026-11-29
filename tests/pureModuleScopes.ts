import type { Program } from 'oxc-parser';

import { createAliasFlow, flowVisitors } from './pureModuleAliasFlow.js';
import { createBindingFacts } from './pureModuleBindingFacts.js';
import type { ScopeFacts } from './pureModuleBindingFacts.js';
import { createScopeVariables } from './pureModuleScopeManager.js';

export type { ScopeFacts };

export {
  globalRootName,
  isEscapingObject,
  isFunctionValue,
  propertyKey,
  unwrapExpression,
} from './pureModuleBindingFacts.js';

export { flowVisitors };

// The binding facts and the flow call each other, so the facts object exists before either half
// and is filled once both do. Each half's `satisfies` check makes a missing fact a compile error.
export const createScopeFacts = (program: Program): ScopeFacts => {
  const variables = createScopeVariables(program);
  const facts = {} as ScopeFacts;
  const bindings = createBindingFacts(variables, facts);
  const flow = createAliasFlow(program, variables, bindings, facts);

  const bindingFacts = {
    kindOf: bindings.kindOf,
    pathOfValue: bindings.pathOfValue,
  } satisfies Omit<ScopeFacts, keyof typeof flow>;

  Object.assign(facts, flow, bindingFacts);

  return facts;
};
