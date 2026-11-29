import { expect, it } from 'vitest';

import { shellMode } from '../extensions/commit/shellMode.js';
import { shellScriptOf } from './shellScript.js';

// How a guard reads a shell's code: from a word it can read, from standard input, or from a script
// file operand. Both guards must give the same reading for the same option word.
type Reading = 'inline' | 'stdin' | `file:${string}`;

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
