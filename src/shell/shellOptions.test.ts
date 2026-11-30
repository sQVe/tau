import { expect, it } from 'vitest';

import { shellMode } from '../extensions/commit/shellMode.js';
import { classifyShellOption, takesShellOptionValue } from './shellOptions.js';
import type { ShellOptionWord } from './shellOptions.js';
import { shellScriptOf } from './shellScript.js';

type Reading = 'inline' | 'stdin' | 'unreadable' | `file:${string}`;

it.each([
  { word: '-c', expected: { kind: 'inlineCode', attached: undefined, takesValue: false } },
  { word: '-lc', expected: { kind: 'inlineCode', attached: undefined, takesValue: false } },
  {
    word: "-c'git commit'",
    expected: { kind: 'inlineCode', attached: "'git commit'", takesValue: false },
  },
  {
    word: "-c'echo O'",
    expected: { kind: 'inlineCode', attached: "'echo O'", takesValue: false },
  },
  { word: '-sc', expected: { kind: 'inlineCode', attached: undefined, takesValue: false } },
  { word: '-cc', expected: { kind: 'inlineCode', attached: undefined, takesValue: false } },
  { word: '-co', expected: { kind: 'inlineCode', attached: undefined, takesValue: true } },
  { word: '-oc', expected: { kind: 'inlineCode', attached: undefined, takesValue: true } },
  { word: '+c', expected: { kind: 'inlineCode', attached: undefined, takesValue: false } },
  { word: '-s', expected: { kind: 'stdin', mode: 'on', takesValue: false } },
  { word: '+s', expected: { kind: 'stdin', mode: 'stdinOrFile', takesValue: false } },
  { word: '-so', expected: { kind: 'stdin', mode: 'on', takesValue: true } },
  { word: '-os', expected: { kind: 'stdin', mode: 'on', takesValue: true } },
  { word: '--stdin', expected: { kind: 'stdin', mode: 'on', takesValue: false } },
  { word: '-o', expected: { kind: 'value' } },
  { word: '-O', expected: { kind: 'unreadable' } },
  { word: '+O', expected: { kind: 'unreadable' } },
  { word: '-Oa', expected: { kind: 'unreadable' } },
  { word: '-Oc', expected: { kind: 'unreadable' } },
  { word: '-cO', expected: { kind: 'unreadable' } },
  { word: '-xOc', expected: { kind: 'unreadable' } },
  { word: '-Os', expected: { kind: 'unreadable' } },
  { word: '-sO', expected: { kind: 'unreadable' } },
  { word: '-xO', expected: { kind: 'unreadable' } },
  { word: '-Ox', expected: { kind: 'unreadable' } },
  { word: '-Oextglob', expected: { kind: 'unreadable' } },
  { word: '-Oo', expected: { kind: 'unreadable' } },
  { word: '-oO', expected: { kind: 'unreadable' } },
  { word: `-\${X}`, expected: { kind: 'unreadable' } },
  { word: `+\${X}`, expected: { kind: 'unreadable' } },
  { word: `-O\${EMPTY}`, expected: { kind: 'unreadable' } },
  { word: `-o\${EMPTY}`, expected: { kind: 'unreadable' } },
  { word: '-c$X', expected: { kind: 'unreadable' } },
  { word: '--rcfile=$RC', expected: { kind: 'unreadable' } },
  { word: '-euo', expected: { kind: 'value' } },
  { word: '-oco', expected: { kind: 'unreadable' } },
  { word: '-oo', expected: { kind: 'unreadable' } },
  { word: '-ocdablevars', expected: { kind: 'unreadable' } },
  { word: '--rcfile', expected: { kind: 'value' } },
  { word: '--init-file', expected: { kind: 'value' } },
  { word: '--restricted', expected: { kind: 'plain' } },
  { word: 'xargs', expected: { kind: 'plain' } },
  { word: 'script.sh', expected: { kind: 'plain' } },
] satisfies { word: string; expected: ShellOptionWord }[])(
  'classifies $word as $expected.kind',
  ({ word, expected }) => {
    expect(classifyShellOption(word)).toEqual(expected);
  },
);

it.each([
  { word: '-o', takesValue: true },
  { word: '-co', takesValue: true },
  { word: '-os', takesValue: true },
  { word: '--rcfile', takesValue: true },
  { word: '-oc', takesValue: true },
  { word: '-o5', takesValue: false },
  { word: '--stdin', takesValue: false },
  { word: '-c', takesValue: false },
  { word: 'script.sh', takesValue: false },
])('reads $word as taking a value: $takesValue', ({ word, takesValue }) => {
  expect(takesShellOptionValue(word)).toBe(takesValue);
});

const bashGuardReading = (words: readonly string[]): Reading => {
  const script = shellScriptOf(['bash', ...words, 'script.sh']);

  if (script.kind === 'unreadable') {
    return 'unreadable';
  }

  if (script.kind === 'script') {
    return 'inline';
  }

  return script.kind === 'file' ? `file:${script.path}` : 'stdin';
};

const commitGuardReading = (words: readonly string[]): Reading => {
  const mode = shellMode([...words, 'script.sh']);

  if (mode.kind === 'unreadable') {
    return 'unreadable';
  }

  if (mode.kind === 'inline') {
    return 'inline';
  }

  return mode.kind === 'stdin' ? 'stdin' : `file:${mode.names.join(',')}`;
};

it.each([
  { label: '-s', words: ['-s'], reading: 'stdin' },
  { label: '+s', words: ['+s'], reading: 'file:script.sh' },
  { label: '-c', words: ['-c'], reading: 'inline' },
  { label: '+c', words: ['+c'], reading: 'inline' },
  { label: '-oc posix', words: ['-oc', 'posix'], reading: 'inline' },
  { label: '--stdin', words: ['--stdin'], reading: 'stdin' },
  { label: '-co pipefail', words: ['-co', 'pipefail'], reading: 'inline' },
  { label: '-s +s', words: ['-s', '+s'], reading: 'file:script.sh' },
  { label: '-os posix', words: ['-os', 'posix'], reading: 'stdin' },
  { label: '-ocdablevars', words: ['-ocdablevars'], reading: 'unreadable' },
  { label: '-O', words: ['-O'], reading: 'unreadable' },
  { label: '+O', words: ['+O'], reading: 'unreadable' },
  { label: '-Oa', words: ['-Oa'], reading: 'unreadable' },
  { label: '-Oc', words: ['-Oc'], reading: 'unreadable' },
  { label: '-cO', words: ['-cO'], reading: 'unreadable' },
  { label: '-xOc', words: ['-xOc'], reading: 'unreadable' },
  { label: '-Os', words: ['-Os'], reading: 'unreadable' },
  { label: '-sO', words: ['-sO'], reading: 'unreadable' },
  { label: '-xO', words: ['-xO'], reading: 'unreadable' },
  { label: '-Ox', words: ['-Ox'], reading: 'unreadable' },
  { label: '-Oextglob', words: ['-Oextglob'], reading: 'unreadable' },
  { label: '-Oo', words: ['-Oo'], reading: 'unreadable' },
  { label: '-oO', words: ['-oO'], reading: 'unreadable' },
] satisfies { label: string; words: readonly string[]; reading: Reading }[])(
  'reads $label as $reading in both guards',
  ({ words, reading }) => {
    expect({
      bashGuard: bashGuardReading(words),
      commitGuard: commitGuardReading(words),
    }).toEqual({ bashGuard: reading, commitGuard: reading });
  },
);

it.each([
  { words: ['+c', 'nohup app 2>/dev/null'], code: 'nohup app 2>/dev/null' },
  { words: ['-oc', 'posix', 'nohup app 2>/dev/null'], code: 'nohup app 2>/dev/null' },
  { words: ['-co', 'pipefail', 'code'], code: 'code' },
])('reads the same inline code from both guards for $words', ({ words, code }) => {
  expect(shellScriptOf(['bash', ...words])).toEqual({ kind: 'script', script: code });
  expect(shellMode(words)).toEqual({ kind: 'inline', codes: [code] });
});

it('reads the same script file and possible standard input from both guards for -s +s', () => {
  expect(shellScriptOf(['bash', '-s', '+s', 'file.sh'])).toEqual({
    kind: 'file',
    path: 'file.sh',
  });

  expect(shellMode(['-s', '+s', 'file.sh'])).toEqual({
    kind: 'file',
    names: ['file.sh'],
    codes: [],
    stdinMayBeCode: true,
  });
});

it('reads the same doubt from both guards for -ocdablevars', () => {
  expect(shellScriptOf(['bash', '-ocdablevars', 'f.sh'])).toEqual({
    kind: 'unreadable',
    cause: 'optionWord',
  });

  expect(shellMode(['-ocdablevars', 'f.sh'])).toEqual({ kind: 'unreadable' });
});
