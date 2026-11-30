import { expect, it } from 'vitest';

import {
  expandsAnywhere,
  hasExpansionStart,
  isBraceExpansion,
  isStructuralBrace,
  matchingBrace,
  startsWithExpansion,
} from './shellExpansion.js';

const matchingTable: {
  name: string;
  word: string;
  openIndex: number;
  expected: number | undefined;
}[] = [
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

it.each(matchingTable.map((row) => [row.name, row] as const))('%s', (_name, row) => {
  expect(matchingBrace(row.word, row.openIndex)).toBe(row.expected);
});

const startTable: { name: string; word: string; expected: boolean }[] = [
  { name: 'a variable', word: '$CMD', expected: true },
  { name: 'a lone dollar', word: '$', expected: false },
  { name: 'a variable after literal text', word: 'x$CMD', expected: false },
  { name: 'a closed backtick', word: '`x`', expected: true },
  { name: 'an unclosed backtick', word: '`x', expected: false },
  { name: 'a backtick after literal text', word: 'x`', expected: false },
];

it.each(startTable.map((row) => [row.name, row] as const))(
  'starts with expansion: %s',
  (_name, row) => {
    expect(startsWithExpansion(row.word)).toBe(row.expected);
  },
);

const anywhereTable: { name: string; word: string; expected: boolean }[] = [
  { name: 'a variable', word: '$CMD', expected: true },
  { name: 'a variable after literal text', word: 'x$CMD', expected: true },
  { name: 'a lone dollar', word: '$', expected: false },
  { name: 'a closed backtick', word: '`x`', expected: true },
  { name: 'an unclosed backtick', word: '`x', expected: false },
  { name: 'a brace expansion', word: '{a,b}', expected: true },
  { name: 'a parameter expansion', word: `\${A:-b}`, expected: true },
];

it.each(anywhereTable.map((row) => [row.name, row] as const))(
  'expands anywhere: %s',
  (_name, row) => {
    expect(expandsAnywhere(row.word)).toBe(row.expected);
  },
);

const expansionStartTable: { name: string; word: string; expected: boolean }[] = [
  { name: 'a variable', word: 'x$CMD', expected: true },
  { name: 'a lone dollar', word: 'x$', expected: false },
  { name: 'a closed backtick', word: 'x`y`', expected: true },
  { name: 'an unclosed backtick', word: 'x`y', expected: false },
];

it.each(expansionStartTable.map((row) => [row.name, row] as const))(
  'has an expansion start: %s',
  (_name, row) => {
    expect(hasExpansionStart(row.word)).toBe(row.expected);
  },
);

const braceTable: { name: string; word: string; expected: boolean }[] = [
  { name: 'a brace expansion', word: '{a,b}', expected: true },
  { name: 'a parameter expansion', word: `\${A}`, expected: false },
  { name: 'an unclosed brace', word: '{a', expected: false },
  { name: 'a lone brace', word: '{', expected: false },
];

it.each(braceTable.map((row) => [row.name, row] as const))(
  'is a brace expansion: %s',
  (_name, row) => {
    expect(isBraceExpansion(row.word)).toBe(row.expected);
  },
);

it.each([
  { word: '}', expected: true },
  { word: '{', expected: true },
  { word: '{}', expected: false },
  { word: 'x', expected: false },
])('is a structural brace: $word', ({ word, expected }) => {
  expect(isStructuralBrace(word)).toBe(expected);
});
