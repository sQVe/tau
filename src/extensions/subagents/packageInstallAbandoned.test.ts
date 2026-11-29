import { existsSync, mkdirSync, realpathSync } from 'node:fs';
import * as fsPromises from 'node:fs/promises';
import { join } from 'node:path';

import type { ResolvedPaths } from '@earendil-works/pi-coding-agent';
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest';

import { temporaryDirectory } from '../../../tests/temporaryDirectoryHarness.js';
import { fixtureLoadout } from './fixtures/loadout.js';
import { launchIdFor, snapshotDirectory, writeFakePackage } from './fixtures/packageCache.js';
import { installWorkerPackages } from './packageInstall.js';
import type { WorkerPackageManager } from './packageInstall.js';
import { removeSnapshotDirectory } from './packageSnapshot.js';
import type { FailedRemoval } from './workerFolderSweep.js';

vi.mock(import('node:fs/promises'), { spy: true });
vi.mock(import('./packageSnapshot.js'), { spy: true });

const actualFsPromises = await vi.importActual<typeof fsPromises>('node:fs/promises');

const mountInfoPath = '/proc/self/mountinfo';

const replaceMountinfo = (reply: () => Promise<unknown>): void => {
  vi.mocked(fsPromises.readFile).mockImplementation(((path: string, ...rest: never[]) =>
    path === mountInfoPath
      ? reply()
      : actualFsPromises.readFile(path, ...rest)) as typeof fsPromises.readFile);
};

const source = 'npm:slow';

const resolved = (extension: string, packageRoot: string): ResolvedPaths => ({
  extensions: [
    {
      path: extension,
      enabled: true,
      metadata: {
        source: extension,
        scope: 'temporary',
        origin: 'package',
        packageRoot,
      },
    },
  ],
  skills: [],
  prompts: [],
  themes: [],
});

let loadout = fixtureLoadout('/work');
let snapshot = '';

beforeEach(() => {
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-package-abandoned-');

  loadout = { ...fixtureLoadout('/work'), agentDirectory };
  snapshot = snapshotDirectory(agentDirectory, launchIdFor(source));
});

afterEach(() => {
  vi.restoreAllMocks();
});

const heldInstall = () => {
  const install = Promise.withResolvers<ResolvedPaths>();
  const started = Promise.withResolvers<undefined>();

  const manager: WorkerPackageManager = {
    listConfiguredPackages: () => [],
    resolveExtensionSources: () => {
      started.resolve(undefined);

      return install.promise;
    },
  };

  return { install, manager, started: started.promise };
};

const abandonInstall = async (sink: (removal: FailedRemoval) => void) => {
  const held = heldInstall();
  const abort = new AbortController();

  const installing = installWorkerPackages(
    { ...loadout, packages: [source] },
    () => held.manager,
    abort.signal,
    sink,
    snapshot,
  );

  await held.started;
  abort.abort(new DOMException('Launch cancelled.', 'AbortError'));
  await expect(installing).rejects.toThrow('npm:slow install was cancelled');

  return held;
};

const settleInstall = (held: ReturnType<typeof heldInstall>): void => {
  held.install.resolve(resolved(source, writeFakePackage(loadout.agentDirectory, source)));
};

it('reports the snapshot an abandoned install kept', async () => {
  mkdirSync(snapshot, { recursive: true });

  const canonicalSnapshot = realpathSync(snapshot);
  const mounted = join(canonicalSnapshot, 'mounted');

  mkdirSync(mounted);

  replaceMountinfo(() => Promise.resolve(`1 0 8:1 / ${mounted} rw - ext4 /dev/sda1 rw\n`));

  const removals: FailedRemoval[] = [];
  const held = await abandonInstall((removal) => removals.push(removal));

  settleInstall(held);

  await vi.waitFor(() => {
    expect(removals).toHaveLength(1);
  });

  expect(removals).toEqual([
    {
      folder: snapshot,
      message: `Could not remove temporary folder ${canonicalSnapshot}: it holds the mount point ${mounted}. Unmount it before deleting the folder by hand.`,
    },
  ]);

  expect(existsSync(mounted)).toBe(true);
});

it('reports a rejected cleanup of an abandoned install', async () => {
  vi.mocked(removeSnapshotDirectory).mockRejectedValueOnce(
    new Error('the mount state could not be read'),
  );

  const removals: FailedRemoval[] = [];
  const held = await abandonInstall((removal) => removals.push(removal));

  settleInstall(held);

  await vi.waitFor(() => {
    expect(removals).toHaveLength(1);
  });

  expect(removals).toEqual([
    {
      folder: snapshot,
      message: `Could not remove temporary folder ${snapshot}: the mount state could not be read`,
    },
  ]);
});

it('reports nothing when an abandoned install removed its snapshot', async () => {
  const removalStarted = Promise.withResolvers<undefined>();
  const releaseRemoval = Promise.withResolvers<undefined>();
  const removals: FailedRemoval[] = [];

  vi.mocked(removeSnapshotDirectory).mockImplementationOnce(async () => {
    removalStarted.resolve(undefined);
    await releaseRemoval.promise;

    return undefined;
  });

  const held = await abandonInstall((removal) => removals.push(removal));

  settleInstall(held);
  await removalStarted.promise;
  releaseRemoval.resolve(undefined);

  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });

  expect(removals).toEqual([]);
});
