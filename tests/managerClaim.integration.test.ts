import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { realpath } from 'node:fs/promises';
import { join } from 'node:path';

import { expect, it, vi } from 'vitest';
import type { TestContext } from 'vitest';

import { claimPath, claimState } from '../src/extensions/managerClaim/fixtures/claim.js';
import { readLiveLockHolder } from '../src/fileLock/fileLock.js';
import { get, kill, rm, run } from '../src/hc/hc.js';
import { createTemporaryRepository } from './gitRepository.js';
import type { HcSession } from './hcSessionHarness.js';
import { startHcSession } from './hcSessionHarness.js';
import { readLockOwnerRecord, writeLockOwnerRecord } from './lockOwnerRecord.js';
import { agentDirectoryOf, startClaimSession } from './managerClaimSessionHarness.js';
import { shutdownSession } from './piSession.js';
import { temporaryDirectory } from './temporaryDirectoryHarness.js';

type Cleanup = TestContext['onTestFinished'];

// These tests start real hc terminals, Pi sessions, and holder processes.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const onLinux = process.platform === 'linux';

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

    const agentDirectory = agentDirectoryOf(hc.root);

    const first = await startClaimSession(onTestFinished, { cwd: root, agentDirectory });

    await first.binding;

    const lockPath = claimPath(root);
    const held = claimState().held;
    const before = await readLockOwnerRecord(lockPath);

    expect(held?.root).toBe(await realpath(root));
    expect(before).toBeDefined();

    claimState().held = undefined;

    onTestFinished(() => {
      claimState().held = held;
    });

    const second = await startClaimSession(onTestFinished, { cwd: root, agentDirectory });

    await vi.waitFor(
      () => {
        expect(second.shutdowns, 'the second session shuts down').toEqual(['shutdown']);
      },
      { timeout: 5000 },
    );

    expect(second.laterCalls).toEqual([]);
    expect(second.notices).toHaveLength(1);
    expect(second.notices[0]?.type).toBe('error');
    expect(second.notices[0]?.message).toContain(terminal);
    expect(await readLockOwnerRecord(lockPath)).toEqual(before);

    await shutdownSession(second.session);
  },
);

const takeoverCases: {
  name: string;
  retire: (hc: HcSession, terminal: string) => Promise<void>;
}[] = [
  { name: 'a claim whose terminal runs no Pi', retire: async () => undefined },
  {
    name: 'a claim whose terminal is gone',
    retire: async (hc, terminal) => {
      await kill(hc.runtime, terminal);
      await rm(hc.runtime, terminal);
    },
  },
];

it.skipIf(!onLinux).for(takeoverCases)(
  'takes over $name',
  async ({ retire }, { onTestFinished }) => {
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
      hcSession: hc.environment['HC_SESSION'],
      token: 'old',
    });

    await retire(hc, terminal);

    const started = await startClaimSession(onTestFinished, {
      cwd: root,
      agentDirectory: agentDirectoryOf(hc.root),
    });

    await started.binding;

    expect(started.shutdowns).toEqual([]);
    expect(started.notices).toEqual([]);
    expect(await readLiveLockHolder(lockPath)).toMatchObject({ pid: process.pid });
    expect((await readLockOwnerRecord(lockPath))?.['token']).not.toBe('old');
  },
);
