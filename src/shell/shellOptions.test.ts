import { expect, it } from 'vitest';

import { shellMode } from '../extensions/commit/shellMode.js';
import { classifyShellOption, takesShellOptionValue } from './shellOptions.js';
import type { ShellOptionWord } from './shellOptions.js';
import { shellScriptOf } from './shellScript.js';

// How a guard reads a shell's code: from a word it can read, from standard input, or from a script
// file operand.
type Reading = 'inline' | 'stdin' | `file:${string}`;

it.each([
  { word: '-c', expected: { kind: 'inlineCode', attached: undefined, takesValue: false } },
  { word: '-lc', expected: { kind: 'inlineCode', attached: undefined, takesValue: false } },
  {
    word: "-c'git commit'",
    expected: { kind: 'inlineCode', attached: "'git commit'", takesValue: false },
  },
  { word: '-sc', expected: { kind: 'inlineCode', attached: undefined, takesValue: false } },
  { word: '-cc', expected: { kind: 'inlineCode', attached: 'c', takesValue: false } },
  { word: '-co', expected: { kind: 'inlineCode', attached: 'o', takesValue: true } },
  { word: '-s', expected: { kind: 'stdin', enabled: true, takesValue: false } },
  { word: '+s', expected: { kind: 'stdin', enabled: false, takesValue: false } },
  { word: '-so', expected: { kind: 'stdin', enabled: true, takesValue: true } },
  { word: '--stdin', expected: { kind: 'stdin', enabled: true, takesValue: false } },
  { word: '-o', expected: { kind: 'value' } },
  { word: '-O', expected: { kind: 'value' } },
  { word: '-euo', expected: { kind: 'value' } },
  { word: '-os', expected: { kind: 'plain' } },
  { word: '--rcfile', expected: { kind: 'value' } },
  { word: '--init-file', expected: { kind: 'value' } },
  { word: '-oc', expected: { kind: 'plain' } },
  { word: '+c', expected: { kind: 'plain' } },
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
  { word: '--rcfile', takesValue: true },
  { word: '-oc', takesValue: false },
  { word: '-o5', takesValue: false },
  { word: '--stdin', takesValue: false },
  { word: '-c', takesValue: false },
  { word: 'script.sh', takesValue: false },
])('reads $word as taking a value: $takesValue', ({ word, takesValue }) => {
  expect(takesShellOptionValue(word)).toBe(takesValue);
});

const bashGuardReading = (option: string): Reading => {
  const script = shellScriptOf(['bash', option, 'script.sh']);

  if (script.kind === 'script') {
    return 'inline';
  }

  return script.kind === 'file' ? `file:${script.path}` : 'stdin';
};

const commitGuardReading = (option: string): Reading => {
  const mode = shellMode([option, 'script.sh']);

  if (mode.kind === 'inline') {
    return 'inline';
  }

  return mode.kind === 'stdin' ? 'stdin' : `file:${mode.names.join(',')}`;
};

// The six option words both guards must read the same way. Other words, such as `-co`, still differ
// and a later change moves them.
it.each([
  { option: '-s', reading: 'stdin' },
  { option: '+s', reading: 'file:script.sh' },
  { option: '-c', reading: 'inline' },
  { option: '+c', reading: 'file:script.sh' },
  { option: '-oc', reading: 'file:script.sh' },
  { option: '--stdin', reading: 'stdin' },
] satisfies { option: string; reading: Reading }[])(
  'reads $option as $reading in both guards',
  ({ option, reading }) => {
    expect({
      bashGuard: bashGuardReading(option),
      commitGuard: commitGuardReading(option),
    }).toEqual({ bashGuard: reading, commitGuard: reading });
  },
);
