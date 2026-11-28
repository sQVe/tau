import { expect, it } from 'vitest';

import { matchingBrace } from './braceMatching.js';

const table: { name: string; word: string; openIndex: number; expected: number | undefined }[] = [
  { name: 'matches a plain brace pair', word: 'a{b}c', openIndex: 1, expected: 3 },
  { name: 'counts nested braces', word: 'a{b{c}d}e', openIndex: 1, expected: 7 },
  {
    name: 'returns undefined for an unclosed brace',
    word: 'a{b{c}d',
    openIndex: 1,
    expected: undefined,
  },
  {
    name: 'returns undefined when openIndex does not point at an opening brace',
    word: 'a{b}c',
    openIndex: 0,
    expected: undefined,
  },
  {
    name: 'returns undefined when openIndex points at a closing brace',
    word: 'a}b{{}}',
    openIndex: 1,
    expected: undefined,
  },
];

it.each(table.map((row) => [row.name, row] as const))('%s', (_name, row) => {
  expect(matchingBrace(row.word, row.openIndex)).toBe(row.expected);
});
