import { expect, it } from 'vitest';

import { maximumBraceDepth, shellMode } from './shellMode.js';

const commaChain = (levels: number, first: string, second: string): string =>
  `${'{'.repeat(levels)}${first}${`,${second}}`.repeat(levels)}`;

const capWord = commaChain(maximumBraceDepth, '-c', 'code');
const pastCapWord = commaChain(maximumBraceDepth + 1, '-c', 'code');
const pastCapRest = Array.from({ length: maximumBraceDepth }, () => 'code');

it('reads both nested alternatives of a capital O brace as code and file', () => {
  expect(shellMode(['{{-O,extglob},commit.sh}'])).toEqual({
    kind: 'file',
    names: ['{{-O,extglob},commit.sh}', 'extglob', 'commit.sh'],
    codes: ['extglob', 'commit.sh'],
    stdinMayBeCode: true,
  });
});

it('keeps only the word after a nested value option as a file', () => {
  expect(shellMode(['{{-o,extglob},commit.sh}'])).toEqual({
    kind: 'file',
    names: ['{{-o,extglob},commit.sh}', 'commit.sh'],
    codes: [],
    stdinMayBeCode: true,
  });
});

it('reads a brace without a top-level comma as a file operand', () => {
  expect(shellMode(['{{-o},extglob}'])).toEqual({
    kind: 'file',
    names: ['{{-o},extglob}', '{-o}'],
    codes: [],
    stdinMayBeCode: false,
  });
});

it('reads a brace without a top-level comma as literal text', () => {
  expect(shellMode(['{-o}'])).toEqual({
    kind: 'file',
    names: ['{-o}'],
    codes: [],
    stdinMayBeCode: false,
  });
});

it('reads the first alternative of a literal brace as a file candidate', () => {
  expect(shellMode(['{commit.sh,x}'])).toEqual({
    kind: 'file',
    names: ['{commit.sh,x}', 'commit.sh'],
    codes: [],
    stdinMayBeCode: false,
  });
});

it('marks a first alternative with a suffix as truncated', () => {
  expect(shellMode(['{{-O,a}x,c}'])).toEqual({
    kind: 'file',
    names: ['{{-O,a}x,c}', 'ax', 'c'],
    codes: ['ax', 'c'],
    stdinMayBeCode: true,
  });
});

it('marks every word of a suffixed brace as code and file', () => {
  expect(shellMode(['{{-c,a}x,b}'])).toEqual({
    kind: 'file',
    names: ['{{-c,a}x,b}', 'ax', 'b'],
    codes: ['ax', 'b'],
    stdinMayBeCode: true,
  });
});

it('reads a suffixed nested brace as one file operand', () => {
  expect(shellMode(['{{-o,a},b}x'])).toEqual({
    kind: 'file',
    names: ['{{-o,a},b}x'],
    codes: [],
    stdinMayBeCode: false,
  });
});

it('reads a nested suffixed brace as one file operand', () => {
  expect(shellMode(['{{a,b}x,c}'])).toEqual({
    kind: 'file',
    names: ['{{a,b}x,c}'],
    codes: [],
    stdinMayBeCode: false,
  });
});

it('flattens a comma chain at the depth cap', () => {
  expect(shellMode([capWord])).toEqual({
    kind: 'file',
    names: [capWord],
    codes: ['code'],
    stdinMayBeCode: true,
  });
});

it('marks a comma chain one level past the depth cap as truncated', () => {
  expect(shellMode([pastCapWord])).toEqual({
    kind: 'file',
    names: [pastCapWord, ...pastCapRest],
    codes: ['code'],
    stdinMayBeCode: true,
  });
});
