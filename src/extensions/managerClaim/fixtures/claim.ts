import { join } from 'node:path';

import type { ExtensionContext } from '@earendil-works/pi-coding-agent';
import { expect, vi } from 'vitest';
import type { Mock, TestContext } from 'vitest';

import { createTemporaryRepository } from '../../../../tests/gitRepository.js';
import type { Exec } from '../../../command.js';
import { holdFileLock } from '../../../fileLock/fileLock.js';
import { releaseManagerClaim } from '../hold.js';

export type Cleanup = TestContext['onTestFinished'];
export type HeldLock = Extract<Awaited<ReturnType<typeof holdFileLock>>, { kind: 'held' }>;
export type ExecResult = Awaited<ReturnType<Exec>>;

interface Notice {
  message: string;
  type: string | undefined;
}

interface HeldManagerClaim {
  root: string;
  release: () => Promise<void>;
}

export interface ManagerClaimState {
  held: HeldManagerClaim | undefined;
}

export interface RecordedHcCall {
  commandArguments: string[];
  timeout: number | undefined;
}

export interface ClaimStartContext {
  context: ExtensionContext;
  notices: Notice[];
  shutdown: Mock<() => void>;
}

const stateKey = Symbol.for('tau.managerClaim.held');
const sharedState = globalThis as { [stateKey]?: ManagerClaimState };

export const claimState = (): ManagerClaimState => {
  const found = sharedState[stateKey];

  if (found === undefined) {
    throw new Error('The manager claim state is missing.');
  }

  return found;
};

export const claimPath = (root: string): string => join(root, '.tau', 'manager', 'claim');

export const claimWorkspace = async (
  onTestFinished: Cleanup,
  role = 'lead',
): Promise<{ root: string; lockPath: string }> => {
  vi.stubEnv('TAU_ROLE', role);

  const root = await createTemporaryRepository(onTestFinished);
  const lockPath = claimPath(root);

  onTestFinished(async () => {
    vi.unstubAllEnvs();
    await releaseManagerClaim('quit');
  });

  return { root, lockPath };
};

export const seedClaim = async (
  onTestFinished: Cleanup,
  options: {
    role?: string;
    terminal?: string | undefined;
    token?: string | undefined;
    hcSession?: string | undefined;
  } = {},
): Promise<{ root: string; lockPath: string; held: HeldLock }> => {
  const { root, lockPath } = await claimWorkspace(onTestFinished, options.role);

  const held = await holdFileLock({
    lockPath,
    checkout: root,
    terminal: options.terminal,
    ...(options.token === undefined ? {} : { token: options.token }),
    ...(options.hcSession === undefined ? {} : { hcSession: options.hcSession }),
  });

  if (held.kind !== 'held') {
    throw new Error('The test could not seed the manager claim.');
  }

  onTestFinished(async () => {
    await held.release();
  });

  return { root, lockPath, held };
};

export const startContext = (cwd: string, mode = 'tui'): ClaimStartContext => {
  const notices: Notice[] = [];
  const shutdown = vi.fn<() => void>();

  const context = {
    cwd,
    mode,
    ui: {
      notify: (message: string, type?: string) => {
        notices.push({ message, type });
      },
    },
    shutdown,
  } as unknown as ExtensionContext;

  return { context, notices, shutdown };
};

export const waitForShutdown = async (shutdown: Mock<() => void>): Promise<void> => {
  await vi.waitFor(
    () => {
      expect(shutdown, 'the session shuts down').toHaveBeenCalledOnce();
    },
    { timeout: 5000 },
  );
};

export const succeeded = (stdout: string): ExecResult => ({
  code: 0,
  killed: false,
  truncated: false,
  stdout,
  stderr: '',
});

export const terminalReply = (cwd: string): string =>
  JSON.stringify({
    address: 't42',
    state: 'live',
    foreground: { pid: 123, name: 'sleep', argv: ['sleep', '60'], cwd },
  });

export const terminalWith = (argv: string[], cwd: string): string =>
  JSON.stringify({
    address: 't42',
    state: 'live',
    foreground: { pid: 123, name: argv[0] ?? 'unknown', argv, cwd },
  });

export const terminalWithoutForeground = (): string =>
  JSON.stringify({ address: 't42', state: 'live' });

export const terminalWithNullForeground = (): string =>
  JSON.stringify({ address: 't42', state: 'live', foreground: null });

export const failedExecResult: ExecResult = {
  code: 1,
  killed: false,
  truncated: false,
  stdout: '',
  stderr: 'hc get t42 failed: socket closed',
};

export const recordingExec = (
  handler: () => ExecResult | Promise<ExecResult>,
): { exec: Exec; calls: RecordedHcCall[] } => {
  const calls: RecordedHcCall[] = [];

  const exec: Exec = async (_command, commandArguments, options) => {
    calls.push({ commandArguments: [...commandArguments], timeout: options?.timeout });

    return handler();
  };

  return { exec, calls };
};
