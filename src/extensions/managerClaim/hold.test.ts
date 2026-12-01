import { join } from 'node:path';

import type { ExtensionContext } from '@earendil-works/pi-coding-agent';
import { expect, it, vi } from 'vitest';

import { createTemporaryRepository } from '../../../tests/gitRepository.js';
import { temporaryDirectory } from '../../../tests/temporaryDirectoryHarness.js';
import type { Exec } from '../../command.js';
import { holdFileLock, readLiveLockHolder } from '../../fileLock/fileLock.js';
import { claimManagerOnStart, releaseManagerClaim } from './hold.js';

interface HeldManagerClaim {
  root: string;
  release: () => Promise<void>;
}

interface ManagerClaimState {
  held: HeldManagerClaim | undefined;
}

const stateKey = Symbol.for('tau.managerClaim.held');
const sharedState = globalThis as { [stateKey]?: ManagerClaimState };

const claimState = (): ManagerClaimState => {
  const found = sharedState[stateKey];

  if (found === undefined) {
    throw new Error('The manager claim state is missing.');
  }

  return found;
};

const claimPath = (root: string): string => join(root, '.tau', 'manager', 'claim');

const startContext = (cwd: string) => {
  const notices: { message: string; type: string | undefined }[] = [];
  const shutdown = vi.fn<() => void>();

  const context = {
    cwd,
    mode: 'tui',
    ui: {
      notify: (message: string, type?: string) => {
        notices.push({ message, type });
      },
    },
    shutdown,
  } as unknown as ExtensionContext;

  return { context, notices, shutdown };
};

const terminalReply = (cwd: string): string =>
  JSON.stringify({
    address: 't42',
    state: 'live',
    foreground: { pid: 123, name: 'sleep', argv: ['sleep', '60'], cwd },
  });

const succeeded = (stdout: string): Awaited<ReturnType<Exec>> => ({
  code: 0,
  killed: false,
  truncated: false,
  stdout,
  stderr: '',
});

const failedExec: Exec = async () => ({
  code: 1,
  killed: false,
  truncated: false,
  stdout: '',
  stderr: 'hc get t42 failed: socket closed',
});

it('takes a plain hold when the adopted claim is released first', async ({ onTestFinished }) => {
  vi.stubEnv('TAU_ROLE', 'lead');

  const root = await createTemporaryRepository(onTestFinished);
  const outside = temporaryDirectory(onTestFinished, 'tau-manager-claim-outside-');
  const lockPath = claimPath(root);
  const held = await holdFileLock({ lockPath, checkout: root, terminal: 't42' });

  if (held.kind !== 'held') {
    throw new Error('The test could not hold the claim it wants the start to adopt.');
  }

  onTestFinished(async () => {
    vi.unstubAllEnvs();
    await releaseManagerClaim('quit');
    await held.release();
  });

  const exec: Exec = async () => {
    await held.release();

    return succeeded(terminalReply(outside));
  };

  const { context, notices, shutdown } = startContext(root);

  await claimManagerOnStart({ type: 'session_start', reason: 'startup' }, context, exec);

  expect(shutdown).not.toHaveBeenCalled();
  expect(notices).toEqual([]);
  expect(claimState().held?.root).toBe(root);
  expect(await readLiveLockHolder(lockPath)).toMatchObject({ pid: process.pid });
});

it('fails when the claim changes holders on every attempt', async ({ onTestFinished }) => {
  vi.stubEnv('TAU_ROLE', 'lead');

  const root = await createTemporaryRepository(onTestFinished);
  const outside = temporaryDirectory(onTestFinished, 'tau-manager-claim-outside-');
  const lockPath = claimPath(root);
  const holds: Awaited<ReturnType<typeof holdFileLock>>[] = [];

  const replaceHolder = async (): Promise<void> => {
    const previous = holds.at(-1);

    if (previous?.kind === 'held') {
      await previous.release();
    }

    holds.push(await holdFileLock({ lockPath, checkout: root, terminal: 't42' }));
  };

  await replaceHolder();

  onTestFinished(async () => {
    vi.unstubAllEnvs();
    await releaseManagerClaim('quit');

    for (const hold of holds) {
      if (hold.kind === 'held') {
        await hold.release();
      }
    }
  });

  const exec: Exec = async () => {
    await replaceHolder();

    return succeeded(terminalReply(outside));
  };

  const { context, notices, shutdown } = startContext(root);

  claimManagerOnStart({ type: 'session_start', reason: 'startup' }, context, exec).catch(
    () => undefined,
  );

  await vi.waitFor(() => {
    expect(shutdown).toHaveBeenCalledOnce();
  });

  expect(notices).toHaveLength(1);

  expect(notices[0]?.message).toContain(
    `The manager claim of ${root} changed holders 3 times in a row.`,
  );
});

it('exits when the holder terminal cannot be read', async ({ onTestFinished }) => {
  vi.stubEnv('TAU_ROLE', 'lead');

  const root = await createTemporaryRepository(onTestFinished);
  const lockPath = claimPath(root);
  const held = await holdFileLock({ lockPath, checkout: root, terminal: 't42' });

  if (held.kind !== 'held') {
    throw new Error('The test could not hold the claim whose terminal it wants to fail to read.');
  }

  onTestFinished(async () => {
    vi.unstubAllEnvs();
    await releaseManagerClaim('quit');
    await held.release();
  });

  const exec: Exec = failedExec;

  const { context, notices, shutdown } = startContext(root);

  claimManagerOnStart({ type: 'session_start', reason: 'startup' }, context, exec).catch(
    () => undefined,
  );

  await vi.waitFor(() => {
    expect(shutdown).toHaveBeenCalledOnce();
  });

  expect(notices).toHaveLength(1);
  expect(notices[0]?.type).toBe('error');
  expect(notices[0]?.message).toContain(`Manager claim failed for ${root}:`);
  expect(notices[0]?.message).toContain('socket closed');
  expect(notices[0]?.message).toContain('This Pi exits.');
});
