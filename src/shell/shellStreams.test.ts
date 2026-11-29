import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { ToolCallEvent } from '@earendil-works/pi-coding-agent';
import { expect, it, onTestFinished } from 'vitest';

import { temporaryDirectory } from '../../tests/temporaryDirectoryHarness.js';
import { decideDetachedOutput } from '../extensions/bashGuard/detachedOutputDecision.js';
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

const bashEvent = (command: string): ToolCallEvent => ({
  type: 'tool_call',
  toolCallId: 'tool-call-1',
  toolName: 'bash',
  input: { command },
});

const bashGuardBlocks = (command: string): boolean =>
  decideDetachedOutput({ toolName: 'bash', command })?.block === true;

const commitGuardBlocks = (command: string, cwd: string): boolean =>
  guardToolCall(bashEvent(command), { cwd })?.block === true;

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
    expect(bashGuardBlocks(command)).toBe(bashGuard);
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

it.each<[string, boolean]>([
  ['/dev/null', true],
  ['/dev//null', true],
  ['/dev/../dev/null', true],
  ['/dev/null/', false],
  ['dev/null', false],
  ['/tmp/null', false],
])('treats %s as the null device: %s', (path, isNull) => {
  expect(isDevNull(path)).toBe(isNull);
});
