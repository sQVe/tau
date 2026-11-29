import { expect, it } from 'vitest';

import { testRegistry } from './pureModuleHarness.js';
import { impurities } from './pureModuleImpurities.js';

it('reports an inline type specifier as a runtime load', () => {
  const source =
    "import { type Task } from '../tasks.js';\nexport type { Facts } from '../facts.js';\nexport const read = (task: Task) => task;\n";

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([
    'src/pure/decide.ts:1: runtime import of ../tasks.js',
  ]);
});
