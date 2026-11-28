import { describe, expect, it } from 'vitest';

import { splitEnvString, splitStringAt } from './envSplitString.js';

describe('splitEnvString', () => {
  it.each([
    { name: 'a space', value: 'a b', result: { kind: 'words', words: ['a', 'b'] } },
    { name: 'a tab', value: 'a\tb', result: { kind: 'words', words: ['a', 'b'] } },
    { name: 'a newline', value: 'a\nb', result: { kind: 'words', words: ['a', 'b'] } },
    { name: 'a carriage return', value: 'a\rb', result: { kind: 'words', words: ['a', 'b'] } },
    { name: 'a vertical tab', value: 'a\vb', result: { kind: 'words', words: ['a', 'b'] } },
    { name: 'a form feed', value: 'a\fb', result: { kind: 'words', words: ['a', 'b'] } },
    {
      name: 'whitespace around and between words',
      value: '  a  b  ',
      result: { kind: 'words', words: ['a', 'b'] },
    },
    {
      name: 'single quotes around a space',
      value: "FOO='a b' sh -c cmd",
      result: { kind: 'words', words: ['FOO=a b', 'sh', '-c', 'cmd'] },
    },
    {
      name: 'an escaped single quote inside single quotes',
      value: "'a\\'b'",
      result: { kind: 'words', words: ["a'b"] },
    },
    {
      name: 'an escaped backslash inside single quotes',
      value: "'a\\\\b'",
      result: { kind: 'words', words: ['a\\b'] },
    },
    {
      name: 'a newline escape inside double quotes',
      value: '"a\\nb"',
      result: { kind: 'words', words: ['a\nb'] },
    },
    {
      name: 'an escaped double quote inside double quotes',
      value: '"a\\"b"',
      result: { kind: 'words', words: ['a"b'] },
    },
    {
      name: 'a separator escape outside quotes',
      value: 'a\\_b',
      result: { kind: 'words', words: ['a', 'b'] },
    },
    {
      name: 'a separator escape inside double quotes',
      value: '"a\\_b"',
      result: { kind: 'words', words: ['a b'] },
    },
    {
      name: 'a stop escape outside quotes',
      value: 'a\\cb',
      result: { kind: 'words', words: ['a'] },
    },
    {
      name: 'an escaped dollar sign outside quotes',
      value: 'a\\$b',
      result: { kind: 'words', words: ['a$b'] },
    },
    {
      name: 'an escaped hash outside quotes',
      value: 'a\\#b',
      result: { kind: 'words', words: ['a#b'] },
    },
    {
      name: 'an escaped newline outside quotes',
      value: 'a\\nb',
      result: { kind: 'words', words: ['a\nb'] },
    },
    {
      name: 'a backslash before an ordinary character inside single quotes',
      value: "'a\\nb'",
      result: { kind: 'words', words: ['a\\nb'] },
    },
    {
      name: 'a dollar sign inside double quotes',
      value: '"a$b"',
      result: { kind: 'unreadable' },
    },
    {
      name: 'an invalid escape inside double quotes',
      value: '"a\\ b"',
      result: { kind: 'ignored' },
    },
    {
      name: 'a stop escape inside double quotes',
      value: '"a\\cb"',
      result: { kind: 'ignored' },
    },
    { name: 'a trailing backslash', value: 'a\\', result: { kind: 'ignored' } },
    {
      name: 'a comment at the start of a word',
      value: '#b c',
      result: { kind: 'words', words: [] },
    },
    {
      name: 'a hash inside a word',
      value: 'a#b c',
      result: { kind: 'words', words: ['a#b', 'c'] },
    },
    { name: 'a dollar sign', value: 'a$b', result: { kind: 'unreadable' } },
    { name: 'a parameter expansion', value: `\${X}`, result: { kind: 'unreadable' } },
    { name: 'an unterminated single quote', value: "'abc", result: { kind: 'ignored' } },
    { name: 'an unterminated double quote', value: '"abc', result: { kind: 'ignored' } },
    { name: 'an invalid escape', value: 'a\\ b', result: { kind: 'ignored' } },
    { name: 'an empty value', value: '', result: { kind: 'words', words: [] } },
    { name: 'only whitespace', value: '   ', result: { kind: 'words', words: [] } },
    { name: 'empty single quotes', value: "''", result: { kind: 'words', words: [''] } },
    { name: 'empty double quotes', value: '""', result: { kind: 'words', words: [''] } },
  ])('splits $name', ({ value, result }) => {
    expect(splitEnvString(value)).toEqual(result);
  });
});

const envValueOptions: ReadonlySet<string> = new Set(['-S', '-u']);

describe('splitStringAt', () => {
  it.each([
    {
      name: 'a short option with its value as the next word',
      words: ['-S', 'v'],
      result: { value: 'v', end: 2 },
    },
    {
      name: 'a short option with its value attached',
      words: ['-Sv'],
      result: { value: 'v', end: 1 },
    },
    {
      name: 'a short option after another letter in the cluster',
      words: ['-iS', 'v'],
      result: { value: 'v', end: 2 },
    },
    {
      name: 'a value option before the short option',
      words: ['-uS', 'v'],
      result: undefined,
    },
    {
      name: 'the long option with its value attached',
      words: ['--split-string=v'],
      result: { value: 'v', end: 1 },
    },
    {
      name: 'the long option with no value',
      words: ['--split-string'],
      result: { value: '', end: 2 },
    },
    {
      name: 'the short option with no value',
      words: ['-S'],
      result: { value: '', end: 2 },
    },
    {
      name: 'a word without a leading dash',
      words: ['xS'],
      result: undefined,
    },
    {
      name: 'a long word that is not a split option',
      words: ['--S', 'v'],
      result: undefined,
    },
    {
      name: 'a lone option terminator',
      words: ['--', 'v'],
      result: undefined,
    },
    {
      name: 'an abbreviated long option with its value as the next word',
      words: ['--split', 'v'],
      result: { value: 'v', end: 2 },
    },
    {
      name: 'an abbreviated long option with its value attached',
      words: ['--split=v'],
      result: { value: 'v', end: 1 },
    },
  ])('reads $name', ({ words, result }) => {
    expect(splitStringAt(words, 0, envValueOptions)).toEqual(result);
  });
});
