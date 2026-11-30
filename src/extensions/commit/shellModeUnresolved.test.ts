import { expect, it } from 'vitest';

import { shellMode } from './shellMode.js';

it.each([
  {
    name: 'an option word with a capital O expansion',
    words: [`-O\${EMPTY}`, 'extglob', 'script.sh'],
  },
  {
    name: 'an option word with a value-letter expansion',
    words: [`-o\${EMPTY}`, 'errexit', 'script.sh'],
  },
  { name: 'an option word with an unresolved letter', words: [`-\${X}`, 'extglob', 'commit.sh'] },
])('reads $name as unreadable', ({ words }) => {
  expect(shellMode(words)).toEqual({ kind: 'unreadable' });
});

it.each([
  { name: 'a double dash', words: ['-c', '--', '-O'] },
  { name: 'a lone dash', words: ['-c', '-', '-O'] },
])('reads the word after $name as inline code', ({ words }) => {
  expect(shellMode(words)).toEqual({ kind: 'inline', codes: ['-O'] });
});
