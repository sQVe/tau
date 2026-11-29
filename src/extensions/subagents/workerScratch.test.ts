import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import type { Stats } from 'node:fs';
import * as fsPromises from 'node:fs/promises';
import { join } from 'node:path';

import { expect, it, onTestFinished, vi } from 'vitest';

import { temporaryDirectory } from '../../../tests/temporaryDirectoryHarness.js';
import { quoteShellArgument } from '../../shell/shell.js';
import {
  createScratchDirectory,
  errorAfterScratchCleanup,
  removeAgentTemporaryFolder,
  removeScratchDirectory,
  repairPermissions,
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

const permissionsNotEnforced = process.getuid?.() === 0 || process.platform === 'win32';

vi.mock(import('node:fs/promises'), { spy: true });

const actualFsPromises = await vi.importActual<typeof fsPromises>('node:fs/promises');

const replaceLstat = (path: string, reply: () => Promise<unknown>): void => {
  vi.mocked(fsPromises.lstat).mockImplementation(((target: string, ...rest: never[]) =>
    target === path
      ? reply()
      : actualFsPromises.lstat(target, ...rest)) as typeof fsPromises.lstat);
};

const mountInfoPath = '/proc/self/mountinfo';

const replaceMountinfo = (reply: () => Promise<unknown>): void => {
  vi.mocked(fsPromises.readFile).mockImplementation(((path: string, ...rest: never[]) =>
    path === mountInfoPath
      ? reply()
      : actualFsPromises.readFile(path, ...rest)) as typeof fsPromises.readFile);
};

const replaceReaddir = (path: string, reply: () => Promise<unknown>): void => {
  vi.mocked(fsPromises.readdir).mockImplementation(((target: string, ...rest: never[]) =>
    target === path
      ? reply()
      : actualFsPromises.readdir(target, ...rest)) as typeof fsPromises.readdir);
};

const readOnlyTree = (prefix: string) => {
  const agentDirectory = temporaryDirectory(onTestFinished, prefix);
  const folder = join(scratchRootFor(agentDirectory), 'one');
  const locked = join(folder, 'locked');

  mkdirSync(locked, { recursive: true });
  writeFileSync(join(locked, 'keep.txt'), 'keep');
  chmodSync(locked, 0o555);

  onTestFinished(() => {
    restorePermissions(folder);
  });

  return { agentDirectory, folder, locked };
};

const removeProcessOwner = (): void => {
  const descriptor = Object.getOwnPropertyDescriptor(process, 'getuid');

  Reflect.deleteProperty(process, 'getuid');

  onTestFinished(() => {
    if (descriptor !== undefined) {
      Object.defineProperty(process, 'getuid', descriptor);
    }
  });
};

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

it.skipIf(permissionsNotEnforced)('removes a folder holding read-only directories', async () => {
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

  onTestFinished(() => {
    chmodSync(target, 0o755);
    restorePermissions(folder);
  });

  chmodSync(target, 0o555);
  chmodSync(locked, 0o555);

  expect(await removeAgentTemporaryFolder(agentDirectory, 'ws', 'one')).toBeUndefined();
  expect(existsSync(folder)).toBe(false);
  expect(statSync(target).mode & 0o777).toBe(0o555);
  expect(readdirSync(target)).toEqual(['keep.txt']);
  expect(readFileSync(join(target, 'keep.txt'), 'utf8')).toBe('keep');
});

it('continues when a listed child vanishes during the writable pass', async () => {
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-scratch-stale-');
  const folder = join(scratchRootFor(agentDirectory), 'one');
  const locked = join(folder, 'locked');
  const vanishing = join(locked, 'keep.txt');

  mkdirSync(locked, { recursive: true });
  writeFileSync(vanishing, 'keep');
  chmodSync(locked, 0o555);

  onTestFinished(() => {
    restorePermissions(folder);
  });

  replaceLstat(vanishing, () =>
    Promise.reject(Object.assign(new Error('gone'), { code: 'ENOENT' })),
  );

  onTestFinished(() => {
    vi.mocked(fsPromises.lstat).mockRestore();
  });

  expect(await removeAgentTemporaryFolder(agentDirectory, 'ws', 'one')).toBeUndefined();
  expect(existsSync(folder)).toBe(false);
});

it('treats a root that vanishes during the repair as removed', async () => {
  const { agentDirectory, folder } = readOnlyTree('tau-scratch-root-');
  let vanished = false;

  vi.mocked(fsPromises.rm).mockRejectedValueOnce(
    Object.assign(new Error('denied'), { code: 'EACCES' }),
  );

  replaceLstat(folder, () => {
    restorePermissions(folder);
    rmSync(folder, { recursive: true, force: true });
    vanished = true;

    return Promise.reject(Object.assign(new Error('gone'), { code: 'ENOENT' }));
  });

  onTestFinished(() => {
    vi.mocked(fsPromises.rm).mockRestore();
    vi.mocked(fsPromises.lstat).mockRestore();
  });

  expect(await removeAgentTemporaryFolder(agentDirectory, 'ws', 'one')).toBeUndefined();
  expect(vanished).toBe(true);
  expect(existsSync(folder)).toBe(false);
});

it.skipIf(permissionsNotEnforced)('fails the pass when a child cannot be read', async () => {
  const { agentDirectory, folder, locked } = readOnlyTree('tau-scratch-read-error-');
  const removalsBefore = vi.mocked(fsPromises.rm).mock.calls.length;

  replaceLstat(join(locked, 'keep.txt'), () =>
    Promise.reject(Object.assign(new Error('read failed'), { code: 'EIO' })),
  );

  onTestFinished(() => {
    vi.mocked(fsPromises.lstat).mockRestore();
  });

  const error = await removeAgentTemporaryFolder(agentDirectory, 'ws', 'one');

  expect(error).toContain('read failed');
  expect(vi.mocked(fsPromises.rm).mock.calls.length - removalsBefore).toBe(1);
  expect(existsSync(folder)).toBe(true);
});

it('continues when a directory vanishes before it is listed', async () => {
  const { agentDirectory, folder, locked } = readOnlyTree('tau-scratch-list-gone-');

  replaceReaddir(locked, () =>
    Promise.reject(Object.assign(new Error('gone'), { code: 'ENOENT' })),
  );

  onTestFinished(() => {
    vi.mocked(fsPromises.readdir).mockRestore();
  });

  expect(await removeAgentTemporaryFolder(agentDirectory, 'ws', 'one')).toBeUndefined();
  expect(existsSync(folder)).toBe(false);
});

it('fails the pass when a directory cannot be listed', async () => {
  const { agentDirectory, folder, locked } = readOnlyTree('tau-scratch-list-error-');
  const removalsBefore = vi.mocked(fsPromises.rm).mock.calls.length;

  replaceReaddir(locked, () =>
    Promise.reject(Object.assign(new Error('list failed'), { code: 'EACCES' })),
  );

  onTestFinished(() => {
    vi.mocked(fsPromises.readdir).mockRestore();
  });

  const error = await removeAgentTemporaryFolder(agentDirectory, 'ws', 'one');

  expect(error).toContain('list failed');
  expect(vi.mocked(fsPromises.rm).mock.calls.length - removalsBefore).toBe(1);
  expect(existsSync(folder)).toBe(true);
});

it.skipIf(permissionsNotEnforced)(
  'stops after a failing repair and returns one message without a retry',
  async () => {
    const agentDirectory = temporaryDirectory(onTestFinished, 'tau-scratch-repair-');
    const folder = join(scratchRootFor(agentDirectory), 'one');
    const failing = join(folder, 'failing');
    const other = join(folder, 'other');

    for (const path of [failing, other]) {
      mkdirSync(path, { recursive: true });
      writeFileSync(join(path, 'keep.txt'), 'keep');
      chmodSync(path, 0o555);
    }

    onTestFinished(() => {
      restorePermissions(folder);
    });

    const { promise: otherFinished, resolve: finishOther } = Promise.withResolvers<undefined>();
    const removalsBefore = vi.mocked(fsPromises.rm).mock.calls.length;

    vi.mocked(fsPromises.chmod).mockImplementation(((path: string, mode: number) => {
      if (path === failing) {
        return Promise.reject(Object.assign(new Error('repair failed'), { code: 'EIO' }));
      }

      if (path === other) {
        return otherFinished.then(() => actualFsPromises.chmod(path, mode));
      }

      return actualFsPromises.chmod(path, mode);
    }) as typeof fsPromises.chmod);

    onTestFinished(() => {
      vi.mocked(fsPromises.chmod).mockRestore();
    });

    const removal = removeAgentTemporaryFolder(agentDirectory, 'ws', 'one');

    await vi.waitFor(() => {
      const otherVisitStarted = vi
        .mocked(fsPromises.chmod)
        .mock.calls.some(([path]) => path === other);

      expect(otherVisitStarted).toBe(true);
    });

    const settled = await Promise.race([
      removal.then(() => 'returned'),
      new Promise<string>((resolve) => {
        setTimeout(() => {
          resolve('pending');
        }, 0);
      }),
    ]);

    expect(settled).toBe('pending');

    finishOther(undefined);

    const error = await removal;

    expect(error).toContain('repair failed');
    expect(error).toContain(`chmod -R u+w ${quoteShellArgument(folder)}`);
    expect(vi.mocked(fsPromises.rm).mock.calls.length - removalsBefore).toBe(1);
    expect(statSync(other).mode & 0o777).toBe(0o755);
  },
);

it.skipIf(permissionsNotEnforced)(
  'names the folder and the fix when the retry removal fails',
  async () => {
    const agentDirectory = temporaryDirectory(onTestFinished, 'tau-scratch-stuck-');
    const folder = join(scratchRootFor(agentDirectory), 'one');
    const locked = join(folder, 'locked');
    const keep = join(locked, 'keep.txt');

    mkdirSync(locked, { recursive: true });
    writeFileSync(keep, 'keep');
    chmodSync(keep, 0o444);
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
    const quoted = quoteShellArgument(folder);

    expect(removals).toBe(2);

    expect(error).toBe(
      `Could not remove temporary folder ${folder}: still denied. Fix its permissions and delete it by hand, for example: chmod -R u+w ${quoted} && rm -rf ${quoted}`,
    );

    expect(statSync(keep).mode & 0o777).toBe(0o444);
    expect(existsSync(folder)).toBe(true);
  },
);

it('quotes an apostrophe in the folder name', async () => {
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-scratch-quote-');
  const folder = join(scratchRootFor(agentDirectory), "one's");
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

  const error = await removeAgentTemporaryFolder(agentDirectory, 'ws', "one's");
  const quoted = quoteShellArgument(folder);

  expect(quoted).not.toBe(folder);
  expect(error).toContain(`chmod -R u+w ${quoted} && rm -rf ${quoted}`);
  expect(error).toContain(String.raw`one'\''s`);
});

it('refuses a folder that holds a mount point before deleting anything', async () => {
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-scratch-mount-');
  const folder = join(scratchRootFor(agentDirectory), 'one');
  const mounted = join(folder, 'mounted');
  const kept = join(mounted, 'data.txt');

  mkdirSync(mounted, { recursive: true });
  writeFileSync(kept, 'keep');

  replaceMountinfo(() => Promise.resolve(`1 0 8:1 / ${mounted} rw - ext4 /dev/sda1 rw\n`));

  onTestFinished(() => {
    vi.mocked(fsPromises.readFile).mockRestore();
  });

  const removalsBefore = vi.mocked(fsPromises.rm).mock.calls.length;
  const error = await removeAgentTemporaryFolder(agentDirectory, 'ws', 'one');

  expect(error).toContain(`temporary folder ${folder}:`);
  expect(error).toContain(`mount point ${mounted}.`);
  expect(error).toMatch(/unmount[^.]*before deleting/iu);
  expect(vi.mocked(fsPromises.rm).mock.calls.length - removalsBefore).toBe(0);
  expect(existsSync(kept)).toBe(true);
  expect(readFileSync(kept, 'utf8')).toBe('keep');
});

it('removes a read-only tree when no mount point sits inside it', async () => {
  const { agentDirectory, folder } = readOnlyTree('tau-scratch-mount-');

  replaceMountinfo(() => Promise.resolve('1 0 8:1 / /elsewhere rw - ext4 /dev/sda1 rw\n'));

  onTestFinished(() => {
    vi.mocked(fsPromises.readFile).mockRestore();
  });

  expect(await removeAgentTemporaryFolder(agentDirectory, 'ws', 'one')).toBeUndefined();

  const mountInfoReads = vi
    .mocked(fsPromises.readFile)
    .mock.calls.filter(([path]) => path === mountInfoPath);

  expect(mountInfoReads).toHaveLength(1);
  expect(existsSync(folder)).toBe(false);
});

it('removes a writable folder when only a sibling shares its prefix', async () => {
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-scratch-mount-');
  const folder = join(scratchRootFor(agentDirectory), 'one');

  mkdirSync(folder, { recursive: true });

  replaceMountinfo(() => Promise.resolve(`1 0 8:1 / ${folder}-other rw - ext4 /dev/sda1 rw\n`));

  onTestFinished(() => {
    vi.mocked(fsPromises.readFile).mockRestore();
  });

  const removalsBefore = vi.mocked(fsPromises.rm).mock.calls.length;

  expect(await removeAgentTemporaryFolder(agentDirectory, 'ws', 'one')).toBeUndefined();
  expect(vi.mocked(fsPromises.rm).mock.calls.length - removalsBefore).toBe(1);
  expect(existsSync(folder)).toBe(false);
});

it('refuses a folder that is itself a mount point', async () => {
  const { agentDirectory, folder } = readOnlyTree('tau-scratch-mount-');

  replaceMountinfo(() => Promise.resolve(`1 0 8:1 / ${folder} rw - ext4 /dev/sda1 rw\n`));

  onTestFinished(() => {
    vi.mocked(fsPromises.readFile).mockRestore();
  });

  const chmodCalls = vi.mocked(fsPromises.chmod).mock.calls.length;
  const removalsBefore = vi.mocked(fsPromises.rm).mock.calls.length;
  const error = await removeAgentTemporaryFolder(agentDirectory, 'ws', 'one');

  expect(error).toContain(`temporary folder ${folder}:`);
  expect(error).toMatch(/unmount[^.]*before deleting/iu);
  expect(error).not.toContain('chmod -R');
  expect(error).not.toContain('rm -rf');
  expect(vi.mocked(fsPromises.chmod).mock.calls.length).toBe(chmodCalls);
  expect(vi.mocked(fsPromises.rm).mock.calls.length - removalsBefore).toBe(0);
  expect(existsSync(folder)).toBe(true);
});

it('refuses a folder that holds a nested mount point', async () => {
  const { agentDirectory, folder, locked } = readOnlyTree('tau-scratch-mount-');
  const mountPoint = `${folder}/locked mount`;

  replaceMountinfo(() =>
    Promise.resolve(`1 0 8:1 / ${folder}/locked\\040mount rw - ext4 /dev/sda1 rw\n`),
  );

  onTestFinished(() => {
    vi.mocked(fsPromises.readFile).mockRestore();
  });

  const chmodCalls = vi.mocked(fsPromises.chmod).mock.calls.length;
  const removalsBefore = vi.mocked(fsPromises.rm).mock.calls.length;
  const error = await removeAgentTemporaryFolder(agentDirectory, 'ws', 'one');

  expect(error).toContain(`temporary folder ${folder}:`);
  expect(error).toContain(`mount point ${mountPoint}.`);
  expect(error).toMatch(/unmount[^.]*before deleting/iu);
  expect(error).not.toContain('chmod -R');
  expect(error).not.toContain('rm -rf');
  expect(vi.mocked(fsPromises.chmod).mock.calls.length).toBe(chmodCalls);
  expect(vi.mocked(fsPromises.rm).mock.calls.length - removalsBefore).toBe(0);
  expect(statSync(locked).mode & 0o777).toBe(0o555);
  expect(existsSync(folder)).toBe(true);
});

it('reports an unreadable mountinfo row without repairing', async () => {
  const { agentDirectory, folder, locked } = readOnlyTree('tau-scratch-mount-');
  const row = '1 0 8:1 /  rw - ext4 /dev/sda1 rw';

  replaceMountinfo(() => Promise.resolve(`${row}\n`));

  onTestFinished(() => {
    vi.mocked(fsPromises.readFile).mockRestore();
  });

  const chmodCalls = vi.mocked(fsPromises.chmod).mock.calls.length;
  const removalsBefore = vi.mocked(fsPromises.rm).mock.calls.length;
  const error = await removeAgentTemporaryFolder(agentDirectory, 'ws', 'one');

  expect(error).toContain(folder);
  expect(error).toContain('mount state could not be read');
  expect(error).toContain(`Unreadable mountinfo row: ${row}`);
  expect(error).not.toContain('chmod -R');
  expect(error).not.toContain('rm -rf');
  expect(vi.mocked(fsPromises.chmod).mock.calls.length).toBe(chmodCalls);
  expect(vi.mocked(fsPromises.rm).mock.calls.length - removalsBefore).toBe(0);
  expect(statSync(locked).mode & 0o777).toBe(0o555);
  expect(existsSync(folder)).toBe(true);
});

it('reports a mountinfo read error without repairing', async () => {
  const { agentDirectory, folder, locked } = readOnlyTree('tau-scratch-mount-');

  replaceMountinfo(() =>
    Promise.reject(Object.assign(new Error('mountinfo failed'), { code: 'EIO' })),
  );

  onTestFinished(() => {
    vi.mocked(fsPromises.readFile).mockRestore();
  });

  const chmodCalls = vi.mocked(fsPromises.chmod).mock.calls.length;
  const removalsBefore = vi.mocked(fsPromises.rm).mock.calls.length;
  const error = await removeAgentTemporaryFolder(agentDirectory, 'ws', 'one');

  expect(error).toContain(folder);
  expect(error).toContain('mountinfo failed');
  expect(error).toContain('mount state could not be read');
  expect(error).toContain('folder itself or anything inside it');
  expect(error).toMatch(/unmount any match before deleting/iu);
  expect(error).toContain('leave the folder alone');
  expect(error).not.toContain('chmod -R');
  expect(error).not.toContain('rm -rf');
  expect(vi.mocked(fsPromises.chmod).mock.calls.length).toBe(chmodCalls);
  expect(vi.mocked(fsPromises.rm).mock.calls.length - removalsBefore).toBe(0);
  expect(statSync(locked).mode & 0o777).toBe(0o555);
  expect(existsSync(folder)).toBe(true);
});

it('treats a missing mountinfo as no mount points', async () => {
  const { agentDirectory, folder } = readOnlyTree('tau-scratch-mount-');

  replaceMountinfo(() => Promise.reject(Object.assign(new Error('missing'), { code: 'ENOENT' })));

  onTestFinished(() => {
    vi.mocked(fsPromises.readFile).mockRestore();
  });

  expect(await removeAgentTemporaryFolder(agentDirectory, 'ws', 'one')).toBeUndefined();
  expect(existsSync(folder)).toBe(false);
});

it.skipIf(permissionsNotEnforced)(
  'skips every directory when the process owner API is absent',
  async () => {
    const { agentDirectory, folder, locked } = readOnlyTree('tau-scratch-owner-');
    const chmodCalls = vi.mocked(fsPromises.chmod).mock.calls.length;

    let removals = 0;

    vi.mocked(fsPromises.rm).mockImplementation(((path: string, options) => {
      removals += 1;

      if (removals === 1) {
        return actualFsPromises.rm(path, options);
      }

      return Promise.reject(Object.assign(new Error('retry denied'), { code: 'EACCES' }));
    }) as typeof fsPromises.rm);

    onTestFinished(() => {
      vi.mocked(fsPromises.rm).mockRestore();
    });

    removeProcessOwner();

    const error = await removeAgentTemporaryFolder(agentDirectory, 'ws', 'one');

    expect(removals).toBe(2);
    expect(vi.mocked(fsPromises.chmod).mock.calls.length).toBe(chmodCalls);
    expect(error).toContain(`Could not remove temporary folder ${folder}`);
    expect(error).toContain('retry denied');
    expect(statSync(locked).mode & 0o777).toBe(0o555);
    expect(existsSync(folder)).toBe(true);
  },
);

const ownerId = process.getuid?.() ?? 0;
const rootDevice = 11;

const fakeEntry = (fields: { mode: number; uid: number; dev: number }): Stats =>
  ({
    isDirectory: () => true,
    isSymbolicLink: () => false,
    isFile: () => false,
    ...fields,
  }) as unknown as Stats;

const foreignEntries: { name: string; entry: Stats }[] = [
  {
    name: 'a foreign owner',
    entry: fakeEntry({ mode: 0o40555, uid: ownerId + 1, dev: rootDevice }),
  },
  {
    name: 'another device',
    entry: fakeEntry({ mode: 0o40555, uid: ownerId, dev: rootDevice + 1 }),
  },
];

it.each(foreignEntries)('skips a directory with $name', async ({ entry }) => {
  const root = temporaryDirectory(onTestFinished, 'tau-scratch-foreign-');
  const child = join(root, 'locked');
  const inside = join(child, 'inside');

  mkdirSync(inside, { recursive: true });

  onTestFinished(() => {
    restorePermissions(root);
  });

  const readPaths: string[] = [];

  const readEntry = (path: string): Promise<Stats> => {
    readPaths.push(path);

    const entryForPath =
      path === child ? entry : fakeEntry({ mode: 0o40755, uid: ownerId, dev: rootDevice });

    return Promise.resolve(entryForPath);
  };

  const chmodCalls = vi.mocked(fsPromises.chmod).mock.calls.length;

  await repairPermissions(root, readEntry);

  expect(readPaths).toEqual([root, child]);
  expect(vi.mocked(fsPromises.chmod).mock.calls.length).toBe(chmodCalls);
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
