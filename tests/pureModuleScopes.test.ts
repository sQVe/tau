import { parseSync } from 'oxc-parser';
import { expect, it } from 'vitest';

import { createScopeFacts } from './pureModuleScopes.js';

it('refuses to pop the root binding scope', () => {
  const program = parseSync('src/pure/decide.ts', 'export const read = () => 1;\n', {
    range: true,
  }).program;

  const scopes = createScopeFacts(program);

  expect(() => {
    scopes.exit();
  }).toThrow('the binding scope stack would empty');
});
