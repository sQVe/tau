import { spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { ToolCallEvent } from '@earendil-works/pi-coding-agent';
import { expect, it, onTestFinished } from 'vitest';

import { temporaryDirectory } from '../../../tests/temporaryDirectoryHarness.js';
import { guardToolCall } from './guard.js';

const makeBashEvent = (command: string): ToolCallEvent => ({
  type: 'tool_call',
  toolCallId: 'tool-call-1',
  toolName: 'bash',
  input: { command },
});

// A closed standard input makes bash run no code, but its exit status depends on the process context
// it starts in: a normal shell, a pty, and a pipe report 126, while the repository's test runner
// reports 0. The runner's context causes that difference, not the shell, so the case pins that
// nothing runs and accepts either status. The file names a commit, so an inspection would block it.
it('allows a file input that a closed standard input keeps bash from running', () => {
  const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-stdin-');
  const marker = join(directory, 'marker');

  writeFileSync(join(directory, 'script.sh'), `git commit -m x\ntouch ${marker}\n`);

  const bash = spawnSync('bash', ['-c', 'bash < script.sh 0<&-'], {
    cwd: directory,
    encoding: 'utf8',
  });

  // A 126 refusal names the closed descriptor; the runner's silent exit reports nothing.
  const refusalNamesDescriptor = bash.status !== 126 || bash.stderr.includes('Bad file descriptor');

  expect(existsSync(marker)).toBe(false);
  expect([0, 126]).toContain(bash.status);
  expect(refusalNamesDescriptor).toBe(true);

  expect(guardToolCall(makeBashEvent('bash < script.sh 0<&-'), { cwd: directory })).toBeUndefined();
});
