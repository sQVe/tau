import { join } from 'node:path';

import { array, assert, asyncProperty, constantFrom } from 'fast-check';
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest';

import { createHcFake } from '../../../tests/hcFake.js';
import { resolvePropertySeed } from '../../../tests/propertySeedHarness.js';
import { temporaryDirectory } from '../../../tests/temporaryDirectoryHarness.js';
import { notifyOnce } from '../../config/config.js';
import type { HcRuntime } from '../../hc/hc.js';
import type { DeadlineWatchdog } from './deadlineWatchdog.js';
import type { WorkerDelivery } from './workerDelivery.js';
import type { FailedRemoval } from './workerFolderSweep.js';
import { createWorkerScan } from './workerScan.js';
import type { WorkerScanContext } from './workerScan.js';

const manager = 't-manager';

const delivery: WorkerDelivery = {
  deliver: () => undefined,
  showEnded: () => undefined,
  markDeadlinePending: () => undefined,
  clearDeadlinePending: () => undefined,
};

const deadline: DeadlineWatchdog = {
  apply: () => Promise.resolve(),
  clear: () => undefined,
};

const noticeText = (message: string): string =>
  `Abandoned worker package install kept its snapshot: ${message}`;

const removal: FailedRemoval = {
  folder: '/agent/tmp/tau-worker-packages/launch-a',
  message:
    'Could not remove temporary folder /agent/tmp/tau-worker-packages/launch-a: it holds the mount point /agent/tmp/tau-worker-packages/launch-a/mounted. Unmount it before deleting the folder by hand.',
};

const scanSetup = (agentDirectory: string) => {
  const hcFake = createHcFake();
  const notifications: [string, string | undefined][] = [];

  const context = {
    sessionManager: { getEntries: () => [] },
    ui: {
      notify: (message: string, kind: string | undefined) => {
        notifications.push([message, kind]);
      },
    },
    isIdle: () => true,
    signal: undefined,
  } as unknown as WorkerScanContext;

  const hc: HcRuntime = { exec: hcFake.exec, connect: hcFake.connect, cwd: agentDirectory };
  const scanner = createWorkerScan(hc, delivery, deadline, agentDirectory);

  hcFake.reply('ls', JSON.stringify({ terminals: [] }));

  return { context, notifications, scanner };
};

const setup = () => scanSetup(temporaryDirectory(onTestFinished, 'tau-scan-queue-'));

beforeEach(() => {
  vi.stubEnv('HC_TERMINAL_ID', manager);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

it('reports a queued removal once after the sweep notices', async () => {
  const { context, notifications, scanner } = setup();

  scanner.queueRemoval(removal);
  await scanner.scan(context);
  await scanner.scan(context);

  expect(notifications).toEqual([[noticeText(removal.message), 'error']]);
});

it('does not report a folder the sweep already reported', async () => {
  const { context, notifications, scanner } = setup();

  notifyOnce(context.ui, 'worker-folder-sweep', removal.folder, 'seeded sweep notice', 'error');
  notifications.length = 0;

  scanner.queueRemoval(removal);
  await scanner.scan(context);

  expect(notifications).toEqual([]);
});

it('does not report a folder the sweep reports after this path', async () => {
  const { context, notifications, scanner } = setup();

  scanner.queueRemoval(removal);
  await scanner.scan(context);

  notifyOnce(context.ui, 'worker-folder-sweep', removal.folder, 'seeded sweep notice', 'error');

  expect(notifications).toEqual([[noticeText(removal.message), 'error']]);
});

it('keeps a queued removal when the scan is cleared before it reports', async () => {
  const { context, notifications, scanner } = setup();

  scanner.queueRemoval(removal);
  scanner.clear();
  await scanner.scan(context);

  expect(notifications).toEqual([[noticeText(removal.message), 'error']]);
});

it('keeps a queued removal when a stale context fails to notify', async () => {
  const { context, notifications, scanner } = setup();

  const staleContext = {
    ...context,
    get ui() {
      throw new Error('This extension ctx is stale after session replacement or reload.');
    },
  } as unknown as WorkerScanContext;

  scanner.queueRemoval(removal);

  await expect(scanner.scan(staleContext)).resolves.toBeUndefined();
  expect(notifications).toEqual([]);

  await scanner.scan(context);

  expect(notifications).toEqual([[noticeText(removal.message), 'error']]);
});

it('stops reporting queued removals when a notice clears the run', async () => {
  const { context, notifications, scanner } = setup();

  const first: FailedRemoval = {
    folder: '/agent/tmp/tau-worker-packages/launch-a',
    message: 'kept snapshot a',
  };

  const second: FailedRemoval = {
    folder: '/agent/tmp/tau-worker-packages/launch-b',
    message: 'kept snapshot b',
  };

  const clearingContext = {
    ...context,
    ui: {
      notify: (message: string, kind: string | undefined) => {
        notifications.push([message, kind]);
        scanner.clear();
      },
    },
  } as unknown as WorkerScanContext;

  scanner.queueRemoval(first);
  scanner.queueRemoval(second);

  await scanner.scan(clearingContext);

  expect(notifications).toEqual([[noticeText(first.message), 'error']]);

  await scanner.scan(context);

  expect(notifications).toEqual([
    [noticeText(first.message), 'error'],
    [noticeText(second.message), 'error'],
  ]);
});

it('reports a queued removal when its notice throws once', async () => {
  const { context, notifications, scanner } = setup();
  let calls = 0;

  const throwingContext = {
    ...context,
    ui: {
      notify: (message: string, kind: string | undefined) => {
        calls += 1;

        if (calls === 1) {
          throw new Error('notify failed');
        }

        notifications.push([message, kind]);
      },
    },
  } as unknown as WorkerScanContext;

  scanner.queueRemoval(removal);

  await expect(scanner.scan(throwingContext)).resolves.toBeUndefined();
  expect(notifications).toEqual([]);

  await expect(scanner.scan(throwingContext)).resolves.toBeUndefined();
  expect(notifications).toEqual([[noticeText(removal.message), 'error']]);
});

it('reports each queued removal once in queue order for any command sequence', async () => {
  const seed = resolvePropertySeed();
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-scan-queue-');

  await assert(
    asyncProperty(
      array(constantFrom('queue', 'scan', 'clear'), { maxLength: 20 }),
      async (operations) => {
        const { context, notifications, scanner } = scanSetup(agentDirectory);
        const queued: FailedRemoval[] = [];

        for (const operation of operations) {
          if (operation === 'queue') {
            const next: FailedRemoval = {
              folder: join(agentDirectory, 'tmp', 'tau-worker-packages', `launch-${queued.length}`),
              message: `kept snapshot ${queued.length}`,
            };

            queued.push(next);
            scanner.queueRemoval(next);

            continue;
          }

          if (operation === 'scan') {
            await scanner.scan(context);

            continue;
          }

          scanner.clear();
        }

        await scanner.scan(context);

        expect(notifications).toEqual(
          queued.map((queuedRemoval) => [noticeText(queuedRemoval.message), 'error']),
        );
      },
    ),
    { seed, numRuns: 25 },
  );
});
