import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { fauxProvider } from '@earendil-works/pi-ai';
import { SessionManager } from '@earendil-works/pi-coding-agent';
import type {
  ExtensionAPI,
  ExtensionUIContext,
  SessionStartEvent,
} from '@earendil-works/pi-coding-agent';
import { expect, it, vi } from 'vitest';
import type { TestContext } from 'vitest';

import { releaseManagerClaim } from '../src/extensions/managerClaim/hold.js';
import managerClaimExtension from '../src/extensions/managerClaim/managerClaim.js';
import { readLiveLockHolder } from '../src/fileLock/fileLock.js';
import { createTemporaryBareRoot, createTemporaryRepository } from './gitRepository.js';
import { readLockOwnerRecord, writeLockOwnerRecord } from './lockOwnerRecord.js';
import { createPiSession, shutdownSession } from './piSession.js';
import { temporaryDirectory } from './temporaryDirectoryHarness.js';

type Cleanup = TestContext['onTestFinished'];

type PiSession = Awaited<ReturnType<typeof createPiSession>>['session'];
type SessionMode = NonNullable<Parameters<PiSession['bindExtensions']>[0]>['mode'];

interface ClaimSession {
  session: PiSession;
  binding: Promise<void>;
  notices: { message: string; type: string | undefined }[];
  shutdowns: string[];
  laterCalls: string[];
}

const claimPath = (root: string): string => join(root, '.tau', 'manager', 'claim');

const startClaimSession = async (
  onTestFinished: Cleanup,
  options: {
    cwd: string;
    agentDirectory: string;
    mode?: SessionMode;
    reason?: SessionStartEvent['reason'];
  },
): Promise<ClaimSession> => {
  const notices: ClaimSession['notices'] = [];
  const shutdowns: string[] = [];
  const laterCalls: string[] = [];

  const laterExtension = (pi: ExtensionAPI): void => {
    pi.on('session_start', () => {
      laterCalls.push('session_start');
    });
  };

  const { session } = await createPiSession(onTestFinished, {
    cwd: options.cwd,
    agentDirectory: options.agentDirectory,
    providers: [fauxProvider()],
    extensionFactories: [managerClaimExtension, laterExtension],
    sessionManager: SessionManager.inMemory(options.cwd),
    ...(options.reason === undefined
      ? {}
      : { sessionStartEvent: { type: 'session_start', reason: options.reason } }),
  });

  const uiContext = {
    notify: (message: string, type?: string) => {
      notices.push({ message, type });
    },
  } as unknown as ExtensionUIContext;

  const binding = session.bindExtensions({
    uiContext,
    mode: options.mode ?? 'tui',
    shutdownHandler: () => {
      shutdowns.push('shutdown');
    },
    onError: () => undefined,
  });

  return { session, binding, notices, shutdowns, laterCalls };
};

const agentDirectoryOf = (root: string): string => {
  const agentDirectory = join(root, 'agent');

  mkdirSync(agentDirectory, { recursive: true });

  return agentDirectory;
};

const startLiveHolder = (onTestFinished: Cleanup): number => {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
    stdio: 'ignore',
  });

  onTestFinished(() => {
    child.kill();
  });

  return child.pid ?? 0;
};

it('keeps the claim across /new and /reload and frees it on quit', async ({ onTestFinished }) => {
  const root = await createTemporaryRepository(onTestFinished);
  const agentDirectory = agentDirectoryOf(root);
  const lockPath = claimPath(root);

  onTestFinished(async () => {
    await releaseManagerClaim('quit');
  });

  const first = await startClaimSession(onTestFinished, { cwd: root, agentDirectory });

  await first.binding;

  const held = await readLockOwnerRecord(lockPath);

  expect(held).toBeDefined();
  expect(await readLiveLockHolder(lockPath)).toMatchObject({ pid: process.pid });

  await first.session.extensionRunner.emit({ type: 'session_shutdown', reason: 'new' });

  expect(await readLiveLockHolder(lockPath)).toMatchObject({ pid: process.pid });

  const second = await startClaimSession(onTestFinished, {
    cwd: root,
    agentDirectory,
    reason: 'new',
  });

  await second.binding;

  expect(second.shutdowns).toEqual([]);
  expect(await readLockOwnerRecord(lockPath)).toEqual(held);

  await second.session.reload();

  expect(await readLockOwnerRecord(lockPath)).toEqual(held);

  await shutdownSession(second.session);

  expect(await readLiveLockHolder(lockPath)).toBeUndefined();
});

it.for([
  { name: 'worker', role: 'worker', mode: 'tui' },
  { name: 'architect', role: 'architect', mode: 'tui' },
  { name: 'rpc session', role: 'lead', mode: 'rpc' },
] as const)(
  'starts a $name normally in a claimed checkout',
  async ({ role, mode }, { onTestFinished }) => {
    const root = await createTemporaryRepository(onTestFinished);
    const lockPath = claimPath(root);
    const pid = startLiveHolder(onTestFinished);

    await writeLockOwnerRecord(lockPath, { pid, checkout: root, token: 'old' });

    vi.stubEnv('TAU_ROLE', role);

    onTestFinished(async () => {
      vi.unstubAllEnvs();
      await releaseManagerClaim('quit');
    });

    const started = await startClaimSession(onTestFinished, {
      cwd: root,
      agentDirectory: agentDirectoryOf(root),
      mode,
    });

    await started.binding;

    expect(started.shutdowns).toEqual([]);
    expect(started.notices).toEqual([]);
    expect(started.laterCalls).toEqual(['session_start']);
    expect((await readLockOwnerRecord(lockPath))?.['token']).toBe('old');
  },
);

it('a reload without the claim beside a live holder warns and keeps running', async ({
  onTestFinished,
}) => {
  const root = await createTemporaryRepository(onTestFinished);
  const lockPath = claimPath(root);
  const pid = startLiveHolder(onTestFinished);

  await writeLockOwnerRecord(lockPath, { pid, checkout: root, token: 'old' });

  onTestFinished(async () => {
    await releaseManagerClaim('quit');
  });

  const started = await startClaimSession(onTestFinished, {
    cwd: root,
    agentDirectory: agentDirectoryOf(root),
    reason: 'reload',
  });

  await started.binding;

  expect(started.shutdowns).toEqual([]);
  expect(started.notices).toHaveLength(1);
  expect(started.notices[0]?.type).toBe('warning');
  expect(started.notices[0]?.message).toContain(`Checkout ${root} already has a manager:`);
  expect(started.notices[0]?.message).toContain('This session holds no manager claim.');
  expect((await readLockOwnerRecord(lockPath))?.['token']).toBe('old');
});

it('takes the claim in a bare root', async ({ onTestFinished }) => {
  const root = await createTemporaryBareRoot(onTestFinished);
  const lockPath = claimPath(root);

  onTestFinished(async () => {
    await releaseManagerClaim('quit');
  });

  const started = await startClaimSession(onTestFinished, {
    cwd: root,
    agentDirectory: agentDirectoryOf(root),
  });

  await started.binding;

  expect(started.shutdowns).toEqual([]);
  expect(started.notices).toEqual([]);
  expect(await readLiveLockHolder(lockPath)).toMatchObject({ pid: process.pid });
});

it('takes no claim outside a repository', async ({ onTestFinished }) => {
  const root = temporaryDirectory(onTestFinished, 'tau-manager-claim-outside-');

  const started = await startClaimSession(onTestFinished, {
    cwd: root,
    agentDirectory: agentDirectoryOf(root),
  });

  await started.binding;

  expect(started.shutdowns).toEqual([]);
  expect(started.notices).toEqual([]);
  expect(await readLiveLockHolder(claimPath(root))).toBeUndefined();
});

it('exits when the claim cannot be taken', async ({ onTestFinished }) => {
  const root = await createTemporaryRepository(onTestFinished);

  writeFileSync(join(root, '.tau'), 'a file where the folder belongs');

  const started = await startClaimSession(onTestFinished, {
    cwd: root,
    agentDirectory: agentDirectoryOf(root),
  });

  await vi.waitFor(() => {
    expect(started.shutdowns).toEqual(['shutdown']);
  });

  expect(started.laterCalls).toEqual([]);
  expect(started.notices).toHaveLength(1);
  expect(started.notices[0]?.type).toBe('error');
  expect(started.notices[0]?.message).toContain(`Manager claim failed for ${root}:`);
  expect(started.notices[0]?.message).toContain('This Pi exits.');
});
