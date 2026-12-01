import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { realpath } from 'node:fs/promises';
import { join } from 'node:path';

import { fauxProvider } from '@earendil-works/pi-ai';
import { SessionManager } from '@earendil-works/pi-coding-agent';
import type { ExtensionAPI, ExtensionUIContext } from '@earendil-works/pi-coding-agent';
import { expect, it, vi } from 'vitest';
import type { TestContext } from 'vitest';

import managerClaimExtension from '../src/extensions/managerClaim/managerClaim.js';
import { readLiveLockHolder } from '../src/fileLock/fileLock.js';
import { get, kill, rm, run } from '../src/hc/hc.js';
import { createTemporaryRepository } from './gitRepository.js';
import type { HcSession } from './hcSessionHarness.js';
import { startHcSession } from './hcSessionHarness.js';
import { readLockOwnerRecord, writeLockOwnerRecord } from './lockOwnerRecord.js';
import { createPiSession, shutdownSession } from './piSession.js';
import { temporaryDirectory } from './temporaryDirectoryHarness.js';

type Cleanup = TestContext['onTestFinished'];

interface HeldManagerClaim {
  root: string;
  release: () => Promise<void>;
}

interface ManagerClaimState {
  held: HeldManagerClaim | undefined;
}

interface ClaimSession {
  session: Awaited<ReturnType<typeof createPiSession>>['session'];
  binding: Promise<void>;
  notices: { message: string; type: string | undefined }[];
  shutdowns: string[];
  laterCalls: string[];
}

const onLinux = process.platform === 'linux';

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

const startClaimSession = async (
  onTestFinished: Cleanup,
  options: { cwd: string; agentDirectory: string },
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
  });

  const uiContext = {
    notify: (message: string, type?: string) => {
      notices.push({ message, type });
    },
  } as unknown as ExtensionUIContext;

  const binding = session.bindExtensions({
    uiContext,
    mode: 'tui',
    shutdownHandler: () => {
      shutdowns.push('shutdown');
    },
    onError: () => undefined,
  });

  return { session, binding, notices, shutdowns, laterCalls };
};

const startTerminal = async (
  onTestFinished: Cleanup,
  hc: HcSession,
  argv: string[],
  cwd: string,
): Promise<string> => {
  const { address } = await run(hc.runtime, { argv, cwd, background: true });

  onTestFinished(async () => {
    await kill(hc.runtime, address).catch(() => undefined);
  });

  return address;
};

const waitForForeground = async (hc: HcSession, terminal: string): Promise<void> => {
  await vi.waitFor(async () => {
    const reply = await get(hc.runtime, terminal);

    if (reply.foreground === undefined || reply.foreground === null) {
      throw new Error(`Terminal ${terminal} reports no foreground process.`);
    }
  });
};

const stubHcEnvironment = (onTestFinished: Cleanup, hc: HcSession, terminal: string): void => {
  onTestFinished(() => {
    vi.unstubAllEnvs();
  });

  for (const [name, value] of Object.entries(hc.environment)) {
    vi.stubEnv(name, value);
  }

  vi.stubEnv('HC_TERMINAL_ID', terminal);
};

const agentDirectoryOf = (hc: HcSession): string => {
  const agentDirectory = join(hc.root, 'agent');

  mkdirSync(agentDirectory, { recursive: true });

  return agentDirectory;
};

it.skipIf(!onLinux)(
  "a second Pi in a claimed checkout exits and names the first one's terminal",
  async ({ onTestFinished }) => {
    const hc = await startHcSession(onTestFinished);
    const root = await createTemporaryRepository(onTestFinished);
    const scriptDirectory = temporaryDirectory(onTestFinished, 'tau-manager-claim-pi-');
    const script = join(scriptDirectory, 'pi');

    writeFileSync(script, 'setInterval(() => {}, 1000);\n');

    const terminal = await startTerminal(onTestFinished, hc, [process.execPath, script], root);

    await waitForForeground(hc, terminal);
    stubHcEnvironment(onTestFinished, hc, terminal);

    const agentDirectory = agentDirectoryOf(hc);

    const first = await startClaimSession(onTestFinished, { cwd: root, agentDirectory });

    await first.binding;

    const lockPath = claimPath(root);
    const held = claimState().held;
    const before = await readLockOwnerRecord(lockPath);

    expect(held?.root).toBe(await realpath(root));
    expect(before).toBeDefined();

    claimState().held = undefined;

    const second = await startClaimSession(onTestFinished, { cwd: root, agentDirectory });

    await vi.waitFor(() => {
      expect(second.shutdowns).toEqual(['shutdown']);
    });

    expect(second.laterCalls).toEqual([]);
    expect(second.notices).toHaveLength(1);
    expect(second.notices[0]?.type).toBe('error');
    expect(second.notices[0]?.message).toContain(terminal);
    expect(await readLockOwnerRecord(lockPath)).toEqual(before);

    await shutdownSession(second.session);

    claimState().held = held;
  },
  60_000,
);

it.skipIf(!onLinux)(
  'takes over a claim whose terminal runs no Pi',
  async ({ onTestFinished }) => {
    const hc = await startHcSession(onTestFinished);
    const root = await createTemporaryRepository(onTestFinished);
    const terminal = await startTerminal(onTestFinished, hc, ['sleep', '60'], root);

    await waitForForeground(hc, terminal);
    stubHcEnvironment(onTestFinished, hc, terminal);

    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
      stdio: 'ignore',
    });

    onTestFinished(() => {
      child.kill();
    });

    const lockPath = claimPath(root);

    await writeLockOwnerRecord(lockPath, {
      pid: child.pid ?? 0,
      checkout: root,
      terminal,
      token: 'old',
    });

    const started = await startClaimSession(onTestFinished, {
      cwd: root,
      agentDirectory: agentDirectoryOf(hc),
    });

    await started.binding;

    expect(started.shutdowns).toEqual([]);
    expect(started.notices).toEqual([]);
    expect(await readLiveLockHolder(lockPath)).toMatchObject({ pid: process.pid });
    expect((await readLockOwnerRecord(lockPath))?.['token']).not.toBe('old');
  },
  60_000,
);

it.skipIf(!onLinux)(
  'takes over a claim whose terminal is gone',
  async ({ onTestFinished }) => {
    const hc = await startHcSession(onTestFinished);
    const root = await createTemporaryRepository(onTestFinished);
    const terminal = await startTerminal(onTestFinished, hc, ['sleep', '60'], root);

    await waitForForeground(hc, terminal);
    stubHcEnvironment(onTestFinished, hc, terminal);

    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
      stdio: 'ignore',
    });

    onTestFinished(() => {
      child.kill();
    });

    const lockPath = claimPath(root);

    await writeLockOwnerRecord(lockPath, {
      pid: child.pid ?? 0,
      checkout: root,
      terminal,
      token: 'old',
    });

    await kill(hc.runtime, terminal);
    await rm(hc.runtime, terminal);

    const started = await startClaimSession(onTestFinished, {
      cwd: root,
      agentDirectory: agentDirectoryOf(hc),
    });

    await started.binding;

    expect(started.shutdowns).toEqual([]);
    expect(started.notices).toEqual([]);
    expect(await readLiveLockHolder(lockPath)).toMatchObject({ pid: process.pid });
    expect((await readLockOwnerRecord(lockPath))?.['token']).not.toBe('old');
  },
  60_000,
);
