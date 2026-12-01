import { describe, expect, it } from 'vitest';

import { parseShellCommands } from '../../shell/shell.js';
import type { ShellCommand } from '../../shell/shell.js';
import { stdinProgramOf } from './guard.js';
import { stdinSourcesOf } from './stdinSources.js';
import type { StdinPart, StdinSources } from './stdinSources.js';

const shellIndexOf = (commands: readonly ShellCommand[]): number => {
  for (let index = commands.length - 1; index >= 0; index -= 1) {
    if (commands[index]?.arguments[0] === 'bash') {
      return index;
    }
  }

  return -1;
};

const stdinOf = (source: string): StdinSources => {
  const commands = parseShellCommands(source);

  if (commands === undefined) {
    throw new Error(`The source does not parse: ${source}`);
  }

  return stdinSourcesOf(commands, shellIndexOf(commands), stdinProgramOf);
};

const stream = (...parts: StdinPart[]): StdinSources => ({ kind: 'stream', parts });

const empty = stream();

const files = (...paths: string[]): StdinSources =>
  stream(...paths.map((path): StdinPart => ({ kind: 'file', path })));

const code = (...texts: string[]): StdinSources =>
  stream(...texts.map((text): StdinPart => ({ kind: 'text', text })));

const boundary: StdinPart = { kind: 'boundary' };

const pipedCommand = (pipeTarget: number | undefined): ShellCommand => ({
  words: ['tee'],
  arguments: ['tee'],
  inputs: [],
  heredocs: [],
  depth: 0,
  scope: '',
  background: false,
  group: undefined,
  shellId: '0',
  pipeTarget,
  redirections: [],
});

describe('stdinSourcesOf', () => {
  it.each<[string, StdinSources]>([
    ['bash < a.sh', files('a.sh')],
    ["bash <<< 'echo hi'", code('echo hi\n')],
    ['bash < $FILE', { kind: 'unreadable' }],
    ['bash <&-', empty],
    ['bash 0> out.txt', empty],
    ['bash <&3', { kind: 'unreadable' }],
    ['bash', empty],
    ['cat a.sh - b.sh < c.sh | bash', files('a.sh', 'c.sh', 'b.sh')],
    ['cat -n -- -x.sh | bash', files('-x.sh')],
    ['cat <<EOF | bash\n$CMD\nEOF', code('$CMD\n')],
    ['cat a.sh | tee log.txt | bash', files('a.sh')],
    ['ls | bash', empty],
    ['(cat a.sh; cat b.sh) | bash', files('a.sh', 'b.sh')],
    ['cat a.sh | (echo hi; bash)', files('a.sh')],
    ['cat a.sh | ((echo hi); bash)', files('a.sh')],
    ['cat a.sh | (echo hi; (bash))', files('a.sh')],
    ['cat a.sh | ( echo hi ); bash', empty],
    ['bash; cat a.sh | ( echo hi )', empty],
    ['cat a.sh | echo hi; ( echo hi; bash )', empty],
    ['cat a.sh | ( cat b.sh | wc -l; bash )', files('a.sh')],
    ['cat a.sh | (cat b.sh | bash)', files('b.sh')],
    ['cat a.sh | bash < c.sh', files('c.sh')],
    ['cat a.sh | cat - - | bash', files('a.sh')],
    ['cat - - < a.sh | bash', files('a.sh')],
    ['cat a.sh | { cat; cat; } | bash', files('a.sh')],
    [
      'cat - b.sh <<EOF | bash\nline\nEOF',
      stream({ kind: 'text', text: 'line\n' }, { kind: 'file', path: 'b.sh' }),
    ],
    ['bash <<< x', code('x\n')],
    [
      'cat - b.sh <<< x | bash',
      stream({ kind: 'text', text: 'x\n' }, { kind: 'file', path: 'b.sh' }),
    ],
    [
      '{ cat a.sh; echo hi; cat b.sh; } | bash',
      stream({ kind: 'file', path: 'a.sh' }, boundary, { kind: 'file', path: 'b.sh' }),
    ],
  ])('reads the sources of the standard input: %s', (source, expected) => {
    expect(stdinOf(source)).toEqual(expected);
  });

  it('fails closed on a pipe cycle', () => {
    const commands = [pipedCommand(1), pipedCommand(0)];

    expect(stdinSourcesOf(commands, 1, stdinProgramOf)).toEqual({ kind: 'unreadable' });
  });
});
