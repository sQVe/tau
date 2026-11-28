import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import * as fsPromises from 'node:fs/promises';
import { join } from 'node:path';

import { expect, it, onTestFinished, vi } from 'vitest';

import { temporaryDirectory } from '../../../tests/temporaryDirectoryHarness.js';
import {
  createScratchDirectory,
  errorAfterScratchCleanup,
  removeAgentTemporaryFolder,
  removeScratchDirectory,
  scratchDirectoryFor,
  scratchRootFor,
} from './workerScratch.js';

// The test harness deletes without a writable pass, so a failing test would leave its read-only
// directories behind.
const restorePermissions = (path: string): void => {
  if (!existsSync(path)) {
    return;
  }

  const entry = lstatSync(path);

  if (!entry.isDirectory()) {
    return;
  }

  chmodSync(path, 0o755);

  for (const name of readdirSync(path)) {
    restorePermissions(join(path, name));
  }
};

const assignmentId = '3f9a2c1d-0000-4000-8000-000000000000';

vi.mock(import('node:fs/promises'), { spy: true });

const actualFsPromises = await vi.importActual<typeof fsPromises>('node:fs/promises');

// Chrome appends this suffix to TMPDIR for its singleton socket.
const chromeSingletonSocketSuffix = '/com.google.Chrome.XXXXXX/SingletonSocket';
// macOS limits a Unix socket path to 103 bytes, the stricter bound Tau uses.
const unixSocketPathLimit = 103;

const socketPathFor = (agentDirectory: string): string =>
  `${scratchDirectoryFor(agentDirectory, assignmentId)}${chromeSingletonSocketSuffix}`;

it.each([
  { agentDirectory: '/home/sqve/.pi/agent', byteLength: 20 },
  { agentDirectory: '/home/sqve/.pi/agent'.padEnd(46, 'x'), byteLength: 46 },
])(
  'keeps the Chrome socket path within the Unix limit for a $byteLength-byte agent directory',
  ({ agentDirectory, byteLength }) => {
    expect(Buffer.byteLength(agentDirectory)).toBe(byteLength);

    expect(Buffer.byteLength(socketPathFor(agentDirectory))).toBeLessThanOrEqual(
      unixSocketPathLimit,
    );
  },
);

it('names the scratch folder with the assignment short id', () => {
  expect(scratchDirectoryFor('/agent', assignmentId)).toBe('/agent/tmp/ws/3f9a2c1d');
});

it.each(['', '.', '..', 'a/b'])(
  'refuses to remove a scratch name that escapes the root: %s',
  async (name) => {
    const agentDirectory = temporaryDirectory(onTestFinished, 'tau-scratch-name-');
    const root = scratchRootFor(agentDirectory);
    const marker = join(root, 'a', 'b', 'keep.txt');

    mkdirSync(join(root, 'a', 'b'), { recursive: true });
    writeFileSync(marker, 'keep');

    const error = await removeScratchDirectory(agentDirectory, name);

    expect(error).toContain(`Invalid temporary folder name ${JSON.stringify(name)}`);

    expect(error).toContain('Cleanup refused');
    expect(existsSync(marker)).toBe(true);
    expect(existsSync(join(agentDirectory, 'tmp'))).toBe(true);
  },
);

it('refuses to remove when the scratch root is a symlink', async () => {
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-scratch-root-');
  const elsewhere = temporaryDirectory(onTestFinished, 'tau-scratch-target-');
  const marker = join(elsewhere, 'one', 'keep.txt');

  mkdirSync(join(elsewhere, 'one'), { recursive: true });
  writeFileSync(marker, 'keep');
  mkdirSync(join(agentDirectory, 'tmp'), { recursive: true });
  symlinkSync(elsewhere, scratchRootFor(agentDirectory));

  const error = await removeScratchDirectory(agentDirectory, 'one');

  expect(error).toContain('redirected');
  expect(existsSync(marker)).toBe(true);
});

it.each(['root', 'tmp'] as const)(
  'refuses to create a scratch folder when the %s is a symlink',
  async (redirected) => {
    const agentDirectory = temporaryDirectory(onTestFinished, 'tau-scratch-create-');
    const elsewhere = temporaryDirectory(onTestFinished, 'tau-scratch-create-target-');

    if (redirected === 'tmp') {
      symlinkSync(elsewhere, join(agentDirectory, 'tmp'));
    } else {
      mkdirSync(join(agentDirectory, 'tmp'), { recursive: true });
      symlinkSync(elsewhere, scratchRootFor(agentDirectory));
    }

    const rootName = redirected === 'tmp' ? 'tmp' : 'ws';

    await expect(
      createScratchDirectory(agentDirectory, '11111111-1111-1111-1111-111111111111'),
    ).rejects.toThrow(`Temporary root ${rootName} is redirected`);

    expect(readdirSync(elsewhere)).toEqual([]);
  },
);

it('creates a private scratch folder under a missing root', async () => {
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-scratch-new-');

  const created = await createScratchDirectory(agentDirectory, 'one');

  expect(created).toBe(true);
  expect(existsSync(scratchDirectoryFor(agentDirectory, 'one'))).toBe(true);
  expect(await createScratchDirectory(agentDirectory, 'one')).toBe(false);
});

it('refuses a regular file at the scratch folder path', async () => {
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-scratch-file-');
  const leaf = scratchDirectoryFor(realpathSync(agentDirectory), 'one');

  mkdirSync(scratchRootFor(realpathSync(agentDirectory)), { recursive: true });
  writeFileSync(leaf, 'not a directory');

  await expect(createScratchDirectory(agentDirectory, 'one')).rejects.toThrow(
    `Scratch path ${leaf} is not a directory.`,
  );

  const entry = statSync(leaf);

  expect(entry.isFile()).toBe(true);
});

it('removes a folder holding read-only directories', async () => {
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-scratch-read-only-');
  const folder = join(scratchRootFor(agentDirectory), 'one');
  const locked = join(folder, 'locked');
  const nested = join(locked, 'nested');

  mkdirSync(nested, { recursive: true });
  writeFileSync(join(locked, 'keep.txt'), 'keep');
  chmodSync(nested, 0o555);
  chmodSync(locked, 0o555);

  onTestFinished(() => {
    restorePermissions(folder);
  });

  expect(await removeAgentTemporaryFolder(agentDirectory, 'ws', 'one')).toBeUndefined();
  expect(existsSync(folder)).toBe(false);
});

it('removes a symlink inside a read-only directory without changing its target', async () => {
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-scratch-link-');
  const elsewhere = temporaryDirectory(onTestFinished, 'tau-scratch-link-target-');
  const target = join(elsewhere, 'target');
  const folder = join(scratchRootFor(agentDirectory), 'one');
  const locked = join(folder, 'locked');
  const link = join(locked, 'link');

  mkdirSync(target);
  writeFileSync(join(target, 'keep.txt'), 'keep');
  mkdirSync(locked, { recursive: true });
  symlinkSync(target, link);
  chmodSync(target, 0o555);
  chmodSync(locked, 0o555);

  onTestFinished(() => {
    chmodSync(target, 0o755);
  });

  expect(await removeAgentTemporaryFolder(agentDirectory, 'ws', 'one')).toBeUndefined();
  expect(existsSync(folder)).toBe(false);
  expect(statSync(target).mode & 0o777).toBe(0o555);
  expect(readdirSync(target)).toEqual(['keep.txt']);
  expect(readFileSync(join(target, 'keep.txt'), 'utf8')).toBe('keep');
});

it('names the folder and the fix when the retry removal fails', async () => {
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-scratch-stuck-');
  const folder = join(scratchRootFor(agentDirectory), 'one');
  const locked = join(folder, 'locked');

  mkdirSync(locked, { recursive: true });
  writeFileSync(join(locked, 'keep.txt'), 'keep');
  chmodSync(locked, 0o555);

  onTestFinished(() => {
    restorePermissions(folder);
  });

  let removals = 0;

  vi.mocked(fsPromises.rm).mockImplementation(((path: string, options) => {
    removals += 1;

    if (removals === 1) {
      return actualFsPromises.rm(path, options);
    }

    return Promise.reject(Object.assign(new Error('still denied'), { code: 'EACCES' }));
  }) as typeof fsPromises.rm);

  onTestFinished(() => {
    vi.mocked(fsPromises.rm).mockRestore();
  });

  const error = await removeAgentTemporaryFolder(agentDirectory, 'ws', 'one');

  expect(removals).toBe(2);

  expect(error).toBe(
    `Could not remove temporary folder ${folder}: still denied. Fix its permissions and delete it by hand, for example: chmod -R u+w '${folder}' && rm -rf '${folder}'`,
  );

  expect(existsSync(folder)).toBe(true);
});

it('returns another removal error without the writable pass', async () => {
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-scratch-io-');
  const folder = join(scratchRootFor(agentDirectory), 'one');

  mkdirSync(folder, { recursive: true });

  vi.mocked(fsPromises.rm).mockRejectedValueOnce(
    Object.assign(new Error('i/o error'), { code: 'EIO' }),
  );

  onTestFinished(() => {
    vi.mocked(fsPromises.rm).mockRestore();
  });

  const error = await removeAgentTemporaryFolder(agentDirectory, 'ws', 'one');

  expect(error).toBe('i/o error');
  expect(existsSync(folder)).toBe(true);
});

it('treats a missing scratch folder as removed', async () => {
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-scratch-missing-');

  expect(await removeScratchDirectory(agentDirectory, 'one')).toBeUndefined();

  mkdirSync(scratchRootFor(agentDirectory), { recursive: true });

  expect(await removeScratchDirectory(agentDirectory, 'one')).toBeUndefined();
});

it('keeps the launch error and adds the scratch cleanup error', async () => {
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-scratch-error-');
  const original = new Error('launch failure');

  const clean = await errorAfterScratchCleanup(agentDirectory, 'one', true, original);
  const refused = await errorAfterScratchCleanup(agentDirectory, '..', true, original);

  expect(clean).toBe(original);
  expect(refused).toBeInstanceOf(Error);
  expect((refused as Error).message).toContain('launch failure');
  expect((refused as Error).message).toContain('Also failed to remove the worker scratch folder');
  expect((refused as Error).cause).toBe(original);
});

it('keeps an existing folder when the launch did not create it', async () => {
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-scratch-existing-');
  const folder = scratchDirectoryFor(agentDirectory, 'one');
  const marker = join(folder, 'keep.txt');
  const original = new Error('launch failure');

  mkdirSync(folder, { recursive: true });
  writeFileSync(marker, 'keep');

  const error = await errorAfterScratchCleanup(agentDirectory, 'one', false, original);

  expect(error).toBe(original);
  expect(existsSync(marker)).toBe(true);
});
