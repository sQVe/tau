import { spawn } from 'node:child_process';

import { expect, vi } from 'vitest';
import type { TestContext } from 'vitest';

import { readProcessStoppedState } from '../src/process/process.js';

// Starts a child and suspends it, so a test can read a stopped process state from ps.
export const startStoppedChild = async (
  onTestFinished: TestContext['onTestFinished'],
): Promise<number> => {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
    stdio: 'ignore',
  });

  const { pid } = child;

  if (pid === undefined) {
    throw new Error('The test could not start a stopped child process.');
  }

  onTestFinished(() => {
    child.kill('SIGKILL');
  });

  process.kill(pid, 'SIGSTOP');

  await vi.waitFor(
    async () => {
      expect(await readProcessStoppedState(pid), `pid ${String(pid)} is stopped`).toBe('stopped');
    },
    { timeout: 5000 },
  );

  return pid;
};
