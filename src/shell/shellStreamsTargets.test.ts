import { expect, it } from 'vitest';

import { parseShell } from './shell.js';
import { streamsOf, targetOf, terminal } from './shellStreams.js';
import type { StreamTarget, Streams } from './shellStreams.js';

type FileAccess = Extract<StreamTarget, { kind: 'file' }>['access'];

const accessOf = (target: StreamTarget): FileAccess | undefined => {
  if (target.kind === 'file') {
    return target.access;
  }

  return undefined;
};

const pathOf = (target: StreamTarget): string | undefined => {
  if (target.kind === 'file') {
    return target.path;
  }

  return undefined;
};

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
  targets: {
    descriptor: number;
    kind: StreamTarget['kind'];
    access?: FileAccess;
    path?: string;
  }[];
}>([
  {
    name: 'a file after a bare `>&`',
    command: 'echo >&log',
    targets: [
      { descriptor: 1, kind: 'file', access: 'writeOnly', path: 'log' },
      { descriptor: 2, kind: 'file', access: 'writeOnly', path: 'log' },
    ],
  },
  {
    name: 'a file after a numbered `>&`',
    command: 'echo 1>&log',
    targets: [{ descriptor: 1, kind: 'unknown' }],
  },
  {
    name: 'a file after `<&` on standard input',
    command: 'cat <&log',
    targets: [
      { descriptor: 0, kind: 'unknown' },
      { descriptor: 1, kind: 'terminal' },
    ],
  },
  {
    name: 'a file after `<>` on standard input',
    command: 'cat 0<>log',
    targets: [{ descriptor: 0, kind: 'file', access: 'readWrite', path: 'log' }],
  },
  {
    name: 'a file after `&>`',
    command: 'echo &>log',
    targets: [
      { descriptor: 1, kind: 'file', access: 'writeOnly', path: 'log' },
      { descriptor: 2, kind: 'file', access: 'writeOnly', path: 'log' },
    ],
  },
  {
    name: 'a file after `>|`',
    command: 'echo >|log',
    targets: [
      { descriptor: 0, kind: 'terminal' },
      { descriptor: 1, kind: 'file', access: 'writeOnly', path: 'log' },
    ],
  },
  {
    name: 'a command that writes to a pipe',
    command: 'echo',
    pipeStdout: pipeTarget,
    pipeDescriptors: [1],
    targets: [{ descriptor: 1, kind: 'file', access: 'writeOnly', path: 'pipe.log' }],
  },
  {
    name: 'a duplicate of a pipe standard output',
    command: 'echo 2>&1',
    pipeStdout: pipeTarget,
    pipeDescriptors: [2],
    targets: [{ descriptor: 2, kind: 'file', access: 'writeOnly', path: 'pipe.log' }],
  },
])('resolves the streams for $name', ({ command, pipeStdout, pipeDescriptors, targets }) => {
  const streams = streamsFor(command, pipeStdout);

  for (const { descriptor, kind, access, path } of targets) {
    const target = targetOf(streams, descriptor);

    expect(target.kind).toBe(kind);
    expect(accessOf(target)).toBe(access);
    expect(pathOf(target)).toBe(path);
  }

  for (const descriptor of pipeDescriptors ?? []) {
    expect(targetOf(streams, descriptor)).toEqual(pipeStdout);
  }
});
