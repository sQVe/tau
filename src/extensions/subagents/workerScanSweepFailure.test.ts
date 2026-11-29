import { existsSync, mkdirSync, realpathSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import * as fsPromises from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest';

import { createHcFake } from '../../../tests/hcFake.js';
import { temporaryDirectory } from '../../../tests/temporaryDirectoryHarness.js';
import { notifyOnce } from '../../config/config.js';
import type { HcRuntime } from '../../hc/hc.js';
import type { DeadlineWatchdog } from './deadlineWatchdog.js';
import type { WorkerDelivery } from './workerDelivery.js';
import { createWorkerScan } from './workerScan.js';
import type { WorkerScanContext } from './workerScan.js';
import { scratchRootFor } from './workerScratch.js';

const manager = 't-manager';

vi.mock(import('node:fs/promises'), { spy: true });

const actualFsPromises = await vi.importActual<typeof fsPromises>('node:fs/promises');

const mountInfoPath = '/proc/self/mountinfo';

const replaceMountinfo = (reply: () => Promise<unknown>): void => {
  vi.mocked(fsPromises.readFile).mockImplementation(((path: string, ...rest: never[]) =>
    path === mountInfoPath
      ? reply()
      : actualFsPromises.readFile(path, ...rest)) as typeof fsPromises.readFile);
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
  vi.setSystemTime(1_000_000);
  vi.stubEnv('HC_TERMINAL_ID', manager);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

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

const setup = () => {
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-scan-sweep-');
  const hcFake = createHcFake();
  const notifications: [string, string | undefined][] = [];

  const context = {
    sessionManager: { getEntries: () => [] },
    ui: {
      notify: (message: string, kind: string | undefined) => {
        notifications.push([message, kind]);
      },
    },
  } as unknown as WorkerScanContext;

  const hc: HcRuntime = { exec: hcFake.exec, connect: hcFake.connect, cwd: agentDirectory };
  const scanner = createWorkerScan(hc, delivery, deadline, agentDirectory);

  hcFake.reply('ls', JSON.stringify({ terminals: [] }));

  return {
    agentDirectory,
    context,
    notifications,
    scanner,
    scratchRoot: scratchRootFor(agentDirectory),
  };
};

const redirectedRoot = (scratchRoot: string, names: readonly string[]): string => {
  const elsewhere = temporaryDirectory(onTestFinished, 'tau-scan-redirect-');
  const folders = names.map((name) => join(elsewhere, name));

  for (const folder of folders) {
    mkdirSync(folder);
  }

  mkdirSync(dirname(scratchRoot), { recursive: true });
  symlinkSync(elsewhere, scratchRoot);
  vi.setSystemTime(statSync(folders[0] ?? elsewhere).birthtimeMs + 120_000);

  return elsewhere;
};

const redirectedNotice = (agentDirectory: string, elsewhere: string, name: string): string => {
  const expectedRoot = scratchRootFor(realpathSync(agentDirectory));
  const canonicalRoot = realpathSync(elsewhere);

  return `Worker folder sweep failed: Temporary root ${expectedRoot} is redirected to ${canonicalRoot}. Cleanup of ${join(expectedRoot, name)} refused. Inspect the redirected root before you change anything there by hand.`;
};

const bornAt = (folder: string): number => {
  const stats = statSync(folder);

  return stats.birthtimeMs > 0 ? stats.birthtimeMs : stats.mtimeMs;
};

it('notifies a mounted scratch folder once across scans', async () => {
  const { context, notifications, scanner, scratchRoot } = setup();
  const folder = join(scratchRoot, 'assignment-a');
  const mounted = join(folder, 'mounted');
  const kept = join(mounted, 'data.txt');

  mkdirSync(mounted, { recursive: true });
  writeFileSync(kept, 'keep');
  vi.setSystemTime(bornAt(folder) + 120_000);

  replaceMountinfo(() => Promise.resolve(`1 0 8:1 / ${mounted} rw - ext4 /dev/sda1 rw\n`));

  onTestFinished(() => {
    vi.mocked(fsPromises.readFile).mockRestore();
  });

  await scanner.scan(context);
  await scanner.scan(context);

  expect(notifications).toEqual([
    [
      `Worker folder sweep failed: Could not remove temporary folder ${folder}: it holds the mount point ${mounted}. Unmount it before deleting the folder by hand.`,
      'error',
    ],
  ]);

  expect(existsSync(kept)).toBe(true);
});

it('notifies a failed removal once across scans', async () => {
  const { agentDirectory, context, notifications, scanner, scratchRoot } = setup();

  const elsewhere = redirectedRoot(scratchRoot, ['assignment-a']);

  await scanner.scan(context);
  await scanner.scan(context);

  expect(notifications).toEqual([
    [redirectedNotice(agentDirectory, elsewhere, 'assignment-a'), 'error'],
  ]);
});

it('notifies each failed folder once across scans', async () => {
  const { agentDirectory, context, notifications, scanner, scratchRoot } = setup();

  const elsewhere = redirectedRoot(scratchRoot, ['assignment-a', 'assignment-b']);

  await scanner.scan(context);
  await scanner.scan(context);

  const sorted = notifications.toSorted(([left], [right]) => left.localeCompare(right));

  expect(sorted).toEqual([
    [redirectedNotice(agentDirectory, elsewhere, 'assignment-a'), 'error'],
    [redirectedNotice(agentDirectory, elsewhere, 'assignment-b'), 'error'],
  ]);
});

it('notifies a sweep read error on every scan', async () => {
  const { context, notifications, scanner, scratchRoot } = setup();

  mkdirSync(dirname(scratchRoot), { recursive: true });
  writeFileSync(scratchRoot, 'not a folder');

  await scanner.scan(context);
  await scanner.scan(context);

  expect(notifications).toHaveLength(2);

  for (const [message, kind] of notifications) {
    expect(message).toMatch(/^Worker folder sweep failed: .*ENOTDIR/);
    expect(kind).toBe('error');
  }
});

it('stops reporting failed removals when a notification clears the run', async () => {
  const { agentDirectory, context, notifications, scanner, scratchRoot } = setup();

  const elsewhere = redirectedRoot(scratchRoot, ['assignment-a', 'assignment-b']);

  const clearingContext = {
    ...context,
    ui: {
      notify: (message: string, kind: string | undefined) => {
        notifications.push([message, kind]);
        scanner.clear();
      },
    },
  } as unknown as WorkerScanContext;

  await scanner.scan(clearingContext);

  const folderNotices = ['assignment-a', 'assignment-b'].map((name) =>
    redirectedNotice(agentDirectory, elsewhere, name),
  );

  expect(notifications).toHaveLength(1);
  expect(folderNotices).toContain(notifications[0]?.[0]);
  expect(notifications[0]?.[1]).toBe('error');
});

it('reports a failed removal after another source reported the same folder', async () => {
  const { agentDirectory, context, notifications, scanner, scratchRoot } = setup();

  const elsewhere = redirectedRoot(scratchRoot, ['assignment-a']);

  notifyOnce(context.ui, '', join(scratchRoot, 'assignment-a'), 'seeded', 'error');
  notifications.length = 0;

  await scanner.scan(context);

  expect(notifications).toEqual([
    [redirectedNotice(agentDirectory, elsewhere, 'assignment-a'), 'error'],
  ]);
});
