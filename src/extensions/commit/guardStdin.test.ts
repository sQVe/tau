import { spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, it, onTestFinished, vi } from 'vitest';

import { makeBashEvent } from '../../../tests/bashToolCallHarness.js';
import { temporaryDirectory } from '../../../tests/temporaryDirectoryHarness.js';
import { guardToolCall } from './guard.js';

// The decision case starts one real bash process to check that a closed descriptor runs no code.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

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
    // A blocking read would hang the worker, so the spawn names its own deadline.
    timeout: 5_000,
  });

  const expectedStderr = bash.status === 126 ? 'names the descriptor' : 'reports nothing';

  const reportedStderr = bash.stderr.includes('Bad file descriptor')
    ? 'names the descriptor'
    : 'reports nothing';

  expect(existsSync(marker)).toBe(false);
  expect([0, 126]).toContain(bash.status);
  expect(reportedStderr).toBe(expectedStderr);
  expect(guardToolCall(makeBashEvent('bash < script.sh 0<&-'), { cwd: directory })).toBeUndefined();
});
