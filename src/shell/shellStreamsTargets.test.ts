import { expect, it } from 'vitest';

import { parseShell } from './shell.js';
import { streamsOf, targetOf, terminal } from './shellStreams.js';
import type { StreamTarget, Streams } from './shellStreams.js';

const pipeTarget: StreamTarget = { kind: 'file', path: 'pipe.log', access: 'writeOnly' };

const streamsFor = (command: string, pipeStdout?: StreamTarget): Streams => {
  const parsed = parseShell(command);

  if (parsed.kind !== 'commands') {
    throw new Error(`parseShell could not parse ${command}`);
  }

  const first = parsed.commands[0];

  if (first === undefined) {
    throw new Error(`parseShell found no command in ${command}`);
  }

  return streamsOf(first, new Map([[0, terminal]]), pipeStdout);
};

it.each<{
  name: string;
  command: string;
  pipeStdout?: StreamTarget;
  pipeDescriptors?: number[];
  targets: { descriptor: number; target: StreamTarget }[];
}>([
  {
    name: 'a file after a bare `>&`',
    command: 'echo >&log',
    targets: [
      { descriptor: 1, target: { kind: 'file', path: 'log', access: 'writeOnly' } },
      { descriptor: 2, target: { kind: 'file', path: 'log', access: 'writeOnly' } },
    ],
  },
  {
    name: 'a file after a numbered `>&`',
    command: 'echo 1>&log',
    targets: [{ descriptor: 1, target: { kind: 'unknown' } }],
  },
  {
    name: 'a file after `<&` on standard input',
    command: 'cat <&log',
    targets: [
      { descriptor: 0, target: { kind: 'unknown' } },
      { descriptor: 1, target: { kind: 'terminal' } },
    ],
  },
  {
    name: 'a file after `<>` on standard input',
    command: 'cat 0<>log',
    targets: [{ descriptor: 0, target: { kind: 'file', path: 'log', access: 'readWrite' } }],
  },
  {
    name: 'a file after `&>`',
    command: 'echo &>log',
    targets: [
      { descriptor: 1, target: { kind: 'file', path: 'log', access: 'writeOnly' } },
      { descriptor: 2, target: { kind: 'file', path: 'log', access: 'writeOnly' } },
    ],
  },
  {
    name: 'a file after `>|`',
    command: 'echo >|log',
    targets: [
      { descriptor: 0, target: { kind: 'terminal' } },
      { descriptor: 1, target: { kind: 'file', path: 'log', access: 'writeOnly' } },
    ],
  },
  {
    name: 'a command that writes to a pipe',
    command: 'echo',
    pipeStdout: pipeTarget,
    pipeDescriptors: [1],
    targets: [{ descriptor: 1, target: { kind: 'file', path: 'pipe.log', access: 'writeOnly' } }],
  },
  {
    name: 'a duplicate of a pipe standard output',
    command: 'echo 2>&1',
    pipeStdout: pipeTarget,
    pipeDescriptors: [2],
    targets: [{ descriptor: 2, target: { kind: 'file', path: 'pipe.log', access: 'writeOnly' } }],
  },
])('resolves the streams for $name', ({ command, pipeStdout, pipeDescriptors, targets }) => {
  const streams = streamsFor(command, pipeStdout);

  for (const { descriptor, target } of targets) {
    expect(targetOf(streams, descriptor)).toEqual(target);
  }

  for (const descriptor of pipeDescriptors ?? []) {
    expect(targetOf(streams, descriptor)).toEqual(pipeStdout);
  }
});
