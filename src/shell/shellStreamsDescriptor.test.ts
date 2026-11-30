import { expect, it } from 'vitest';

import { isDescriptor } from './shellStreams.js';

it.each<[string, boolean]>([
  ['1', true],
  ['12', true],
  ['-', true],
  ['a1', false],
  ['1a', false],
  ['log', false],
])('treats %s as a descriptor: %s', (target, namesDescriptor) => {
  expect(isDescriptor(target)).toBe(namesDescriptor);
});
