import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, it, onTestFinished } from 'vitest';

import { blocks } from '../../tests/bashGuardCommands.js';
import { makeBashEvent } from '../../tests/bashToolCallHarness.js';
import { temporaryDirectory } from '../../tests/temporaryDirectoryHarness.js';
import { guardToolCall } from '../extensions/commit/guard.js';
import { parseShell } from './shell.js';
import { streamsOf, targetOf, terminal, isDevNull } from './shellStreams.js';
import type { StreamTarget, Streams } from './shellStreams.js';

const stdinTargetOf = (command: string): StreamTarget | undefined => {
  const parsed = parseShell(command);

  if (parsed.kind !== 'commands') {
    return undefined;
  }

  const first = parsed.commands[0];

  return first === undefined ? undefined : targetOf(streamsOf(first, new Map([[0, terminal]])), 0);
};

const commitGuardBlocks = (command: string, cwd: string): boolean =>
  guardToolCall(makeBashEvent(command), { cwd })?.block === true;

it.each<{
  name: string;
  command: string;
  stdin: StreamTarget['kind'];
  bashGuard: boolean;
  commitGuard: boolean;
}>([
  {
    name: 'a file input',
    command: 'bash < commit.sh &',
    stdin: 'file',
    bashGuard: true,
    commitGuard: true,
  },
  {
    name: 'a heredoc',
    command: 'bash <<EOF &\nnohup app 2>/dev/null\nEOF',
    stdin: 'text',
    bashGuard: true,
    commitGuard: false,
  },
  {
    name: 'a here-string',
    command: "bash <<< 'nohup app 2>/dev/null' &",
    stdin: 'text',
    bashGuard: true,
    commitGuard: false,
  },
  {
    name: 'a duplicate of an opened descriptor',
    command: 'bash 3< commit.sh 0<&3 &',
    stdin: 'file',
    bashGuard: true,
    commitGuard: true,
  },
  {
    name: 'a duplicate of an unopened descriptor',
    command: 'bash -s < clean.sh 0<&7 &',
    stdin: 'unknown',
    bashGuard: true,
    commitGuard: true,
  },
  {
    name: 'a file input closed afterwards',
    command: 'bash < commit.sh 0<&- &',
    stdin: 'closed',
    bashGuard: false,
    commitGuard: false,
  },
  {
    name: 'a numbered redirect to a file',
    command: 'bash 2>&log &',
    stdin: 'terminal',
    bashGuard: true,
    commitGuard: false,
  },
])(
  'reads the same standard input for both guards from $name',
  ({ command, stdin, bashGuard, commitGuard }) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-shell-streams-');

    writeFileSync(join(directory, 'commit.sh'), 'git commit -m x\n');
    writeFileSync(join(directory, 'clean.sh'), 'echo hello\n');

    expect(stdinTargetOf(command)?.kind).toBe(stdin);
    expect(blocks(command)).toBe(bashGuard);
    expect(commitGuardBlocks(command, directory)).toBe(commitGuard);
  },
);

it.each<{ name: string; streams: Streams; descriptor: number; kind: StreamTarget['kind'] }>([
  { name: 'standard output', streams: new Map(), descriptor: 1, kind: 'terminal' },
  { name: 'standard error', streams: new Map(), descriptor: 2, kind: 'terminal' },
  { name: 'another descriptor', streams: new Map(), descriptor: 3, kind: 'unknown' },
  {
    name: 'a descriptor it names',
    streams: new Map([[3, terminal]]),
    descriptor: 3,
    kind: 'terminal',
  },
])('resolves $name without a redirection as $kind', ({ streams, descriptor, kind }) => {
  expect(targetOf(streams, descriptor).kind).toBe(kind);
});

it('does not read a write-only standard input as code', () => {
  const directory = temporaryDirectory(onTestFinished, 'tau-shell-streams-');

  writeFileSync(join(directory, 'log'), 'git commit -m x\n');

  expect(commitGuardBlocks('bash 0<> log &', directory)).toBe(true);
  expect(commitGuardBlocks('bash 0> log &', directory)).toBe(false);
});

it.each<[string, boolean]>([
  ['/dev/null', true],
  ['/dev//null', true],
  ['/dev/../dev/null', true],
  ['/dev/null/', false],
  ['dev/null', false],
  ['/tmp/null', false],
  ['/./dev/null', true],
  ['/../dev/null', true],
  ['/dev/null/.', false],
  ['/dev/null/x/..', false],
])('treats %s as the null device: %s', (path, isNull) => {
  expect(isDevNull(path)).toBe(isNull);
});
