import { execFile, execFileSync } from 'node:child_process';
import type { RmOptions } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { forgetTemporaryDirectory, trackTemporaryDirectory } from './temporaryDirectoryHarness.ts';

type RegisterCleanup = (cleanup: () => Promise<void>) => void;

// A Git child process of a test that timed out can still write into the directory while the cleanup
// removes it, so the removal retries the ENOTEMPTY that follows.
const temporaryDirectoryRemovalOptions: RmOptions = {
  recursive: true,
  force: true,
  maxRetries: 5,
  retryDelay: 100,
};

export const git = async (cwd: string, ...commandArguments: string[]): Promise<string> => {
  const { stdout } = await promisify(execFile)('git', commandArguments, { cwd });

  return stdout.trimEnd();
};

// vite.config.ts sets the Git environment for every test process. The repository and the Git calls
// of the code under test then ignore the developer's configuration.
export const initializeRepositorySync = (directory: string): void => {
  execFileSync('git', ['init', '--quiet', '--initial-branch=main'], { cwd: directory });
};

export const initializeRepository = async (directory: string): Promise<void> => {
  await promisify(execFile)('git', ['init', '--quiet', '--initial-branch=main'], {
    cwd: directory,
  });
};

export const createTemporaryRepository = async (
  registerCleanup: RegisterCleanup,
  prefix = 'tau-repository-',
): Promise<string> => {
  const repositoryDirectory = await mkdtemp(join(tmpdir(), prefix));

  trackTemporaryDirectory(repositoryDirectory);

  registerCleanup(async () => {
    await rm(repositoryDirectory, temporaryDirectoryRemovalOptions);
    forgetTemporaryDirectory(repositoryDirectory);
  });

  await initializeRepository(repositoryDirectory);

  return repositoryDirectory;
};

export const createTemporaryBareRepository = async (
  registerCleanup: RegisterCleanup,
): Promise<string> => {
  const repositoryDirectory = await mkdtemp(join(tmpdir(), 'tau-bare-repository-'));

  trackTemporaryDirectory(repositoryDirectory);

  registerCleanup(async () => {
    await rm(repositoryDirectory, temporaryDirectoryRemovalOptions);
    forgetTemporaryDirectory(repositoryDirectory);
  });

  await promisify(execFile)('git', ['init', '--quiet', '--bare'], { cwd: repositoryDirectory });

  return repositoryDirectory;
};

// Builds the layout Tau checkouts use: a `.git` file pointing at `.bare`, with worktrees beside it.
export const createTemporaryBareRoot = async (
  registerCleanup: RegisterCleanup,
): Promise<string> => {
  const rootDirectory = await mkdtemp(join(tmpdir(), 'tau-bare-root-'));

  trackTemporaryDirectory(rootDirectory);

  registerCleanup(async () => {
    await rm(rootDirectory, temporaryDirectoryRemovalOptions);
    forgetTemporaryDirectory(rootDirectory);
  });

  await promisify(execFile)('git', ['init', '--quiet', '--bare', '.bare'], { cwd: rootDirectory });
  await writeFile(join(rootDirectory, '.git'), 'gitdir: .bare\n');

  return rootDirectory;
};
