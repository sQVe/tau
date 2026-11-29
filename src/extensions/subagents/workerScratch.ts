import type { Stats } from 'node:fs';
import { chmod, lstat, mkdir, readdir, readFile, realpath, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { errorCode, errorMessage, hasErrorCode, isMissingFile, toError } from '../../errors.js';
import { quoteShellArgument } from '../../shell/shell.js';
import {
  decidePermissionRepair,
  isPermissionDenied,
  mountPointInside,
  parseMountPoints,
} from './folderPermissionDecision.js';
import type { PermissionEntryKind } from './folderPermissionDecision.js';
import { assignmentShortId } from './workerName.js';

export type ReadPermissionEntry = (path: string) => Promise<Stats>;

const scratchRootName = 'ws';

export const scratchRootFor = (agentDirectory: string): string =>
  join(agentDirectory, 'tmp', scratchRootName);

export const scratchDirectoryFor = (agentDirectory: string, assignmentId: string): string =>
  join(scratchRootFor(agentDirectory), assignmentShortId(assignmentId));

const refuseRedirected = async (folder: string, rootName: string): Promise<void> => {
  let canonical: string;

  try {
    canonical = await realpath(folder);
  } catch (error) {
    if (isMissingFile(error)) {
      return;
    }

    throw error;
  }

  if (canonical !== folder) {
    throw new Error(`Temporary root ${rootName} is redirected. Creation refused.`);
  }
};

// A redirected root would put the folder where cleanup refuses to remove it. Returns true when this
// call created the leaf, so the caller removes only its own folder.
export const createScratchDirectory = async (
  agentDirectory: string,
  assignmentId: string,
): Promise<boolean> => {
  const canonicalAgent = await realpath(agentDirectory);
  const temporaryFolder = join(canonicalAgent, 'tmp');
  const root = join(temporaryFolder, scratchRootName);

  await refuseRedirected(temporaryFolder, 'tmp');
  await refuseRedirected(root, scratchRootName);

  await mkdir(root, { recursive: true, mode: 0o700 });

  const leaf = join(root, assignmentShortId(assignmentId));

  try {
    await mkdir(leaf, { mode: 0o700 });

    return true;
  } catch (error) {
    if (!hasErrorCode(error, 'EEXIST')) {
      throw error;
    }

    const entry = await lstat(leaf);

    if (!entry.isDirectory()) {
      throw new Error(`Scratch path ${leaf} is not a directory.`, { cause: error });
    }

    return false;
  }
};

const isDotName = (name: string): boolean => name === '' || name === '.' || name === '..';

const hasSeparator = (name: string): boolean => name.includes('/') || name.includes('\\');

const isPathName = (name: string): boolean => !isDotName(name) && !hasSeparator(name);

// Throws when the root is redirected or the name is a path. Returns the folder inside the canonical
// root. `action` names the refused work in the message.
export const guardedTemporaryFolder = async (
  agentDirectory: string,
  rootName: string,
  name: string,
  action: string,
): Promise<string> => {
  if (!isPathName(name)) {
    throw new Error(`Invalid temporary folder name ${JSON.stringify(name)}. ${action} refused.`);
  }

  const canonicalAgent = await realpath(agentDirectory);
  const expectedRoot = join(canonicalAgent, 'tmp', rootName);
  const canonicalRoot = await realpath(expectedRoot);

  if (canonicalRoot !== expectedRoot) {
    throw new Error(
      `Temporary root ${expectedRoot} is redirected to ${canonicalRoot}. ${action} of ${join(expectedRoot, name)} refused. Inspect the redirected root before you change anything there by hand.`,
    );
  }

  return join(canonicalRoot, name);
};

const entryKind = (entry: Stats): PermissionEntryKind => {
  if (entry.isDirectory()) {
    return 'directory';
  }

  if (entry.isSymbolicLink()) {
    return 'symlink';
  }

  if (entry.isFile()) {
    return 'file';
  }

  return 'other';
};

const readChild = async (
  path: string,
  readEntry: ReadPermissionEntry,
): Promise<Stats | undefined> => {
  try {
    return await readEntry(path);
  } catch (error) {
    if (isMissingFile(error)) {
      return undefined;
    }

    throw error;
  }
};

// A directory needs `u+w` for its entries to be deleted and `u+rx` to be listed, so a parent is
// repaired before its entries are read. Files, links, and other entries are never changed.
export const repairPermissions = async (
  root: string,
  readEntry: ReadPermissionEntry,
): Promise<void> => {
  const rootEntry = await readChild(root, readEntry);

  if (rootEntry === undefined) {
    return;
  }

  const processOwnerId = process.getuid?.();
  const rootDevice = rootEntry.dev;

  const visit = async (path: string, entry: Stats): Promise<void> => {
    const decision = decidePermissionRepair({
      kind: entryKind(entry),
      mode: entry.mode,
      ownerId: entry.uid,
      device: entry.dev,
      processOwnerId,
      rootDevice,
    });

    if (decision.action === 'skip') {
      return;
    }

    if (decision.action === 'repair') {
      try {
        await chmod(path, decision.mode);
      } catch (error) {
        if (isMissingFile(error)) {
          return;
        }

        throw error;
      }
    }

    let names: string[];

    try {
      names = await readdir(path);
    } catch (error) {
      if (isMissingFile(error)) {
        return;
      }

      throw error;
    }

    const visits = names.map(async (name) => {
      const childPath = join(path, name);
      const child = await readChild(childPath, readEntry);

      if (child !== undefined) {
        await visit(childPath, child);
      }
    });

    const results = await Promise.allSettled(visits);

    const failures = results.flatMap((result) => {
      if (result.status !== 'rejected' || isMissingFile(result.reason)) {
        return [];
      }

      return [toError(result.reason)];
    });

    const [failure] = failures;

    if (failure !== undefined) {
      throw failure;
    }
  };

  await visit(root, rootEntry);
};

const mountInfoPath = '/proc/self/mountinfo';

const readMountPoints = async (): Promise<string[]> => {
  try {
    return parseMountPoints(await readFile(mountInfoPath, 'utf8'));
  } catch (error) {
    if (isMissingFile(error)) {
      return [];
    }

    throw error;
  }
};

const removalFailureMessage = (folder: string, error: unknown): string => {
  const quotedFolder = quoteShellArgument(folder);

  return `Could not remove temporary folder ${folder}: ${errorMessage(error)}. Fix its permissions and delete it by hand, for example: chmod -R u+w ${quotedFolder} && rm -rf ${quotedFolder}`;
};

const mountFailureMessage = (folder: string, mountPoint: string): string =>
  `Could not remove temporary folder ${folder}: it holds the mount point ${mountPoint}. Unmount it before deleting the folder by hand.`;

const mountReadFailureMessage = (folder: string, error: unknown): string =>
  `Could not remove temporary folder ${folder}: the mount state could not be read: ${errorMessage(error)}. Check whether the folder itself or anything inside it is a mount point, and unmount any match before deleting the folder. If you cannot check, leave the folder alone.`;

const mountRefusal = async (folder: string): Promise<string | undefined> => {
  let mountPoints: string[];

  try {
    mountPoints = await readMountPoints();
  } catch (error) {
    return mountReadFailureMessage(folder, error);
  }

  const mountPoint = mountPointInside(folder, mountPoints);

  return mountPoint === undefined ? undefined : mountFailureMessage(folder, mountPoint);
};

// Returns the cleanup error, so a caller without a handle can still report it. A missing folder is
// success.
export const removeAgentTemporaryFolder = async (
  agentDirectory: string,
  rootName: string,
  name: string,
): Promise<string | undefined> => {
  let folder: string;

  try {
    folder = await guardedTemporaryFolder(agentDirectory, rootName, name, 'Cleanup');
  } catch (error) {
    return isMissingFile(error) ? undefined : errorMessage(error);
  }

  const refusal = await mountRefusal(folder);

  if (refusal !== undefined) {
    return refusal;
  }

  try {
    await rm(folder, { recursive: true, force: true });

    return undefined;
  } catch (error) {
    if (!isPermissionDenied(errorCode(error))) {
      return isMissingFile(error) ? undefined : errorMessage(error);
    }
  }

  try {
    await repairPermissions(folder, lstat);
    await rm(folder, { recursive: true, force: true });

    return undefined;
  } catch (error) {
    return isMissingFile(error) ? undefined : removalFailureMessage(folder, error);
  }
};

export const removeScratchFolder = (
  agentDirectory: string,
  folderName: string,
): Promise<string | undefined> =>
  removeAgentTemporaryFolder(agentDirectory, scratchRootName, folderName);

export const removeScratchDirectory = (
  agentDirectory: string,
  assignmentId: string,
): Promise<string | undefined> =>
  removeScratchFolder(agentDirectory, assignmentShortId(assignmentId));

export const errorAfterScratchCleanup = async (
  agentDirectory: string,
  assignmentId: string,
  createdScratch: boolean,
  error: unknown,
): Promise<unknown> => {
  if (!createdScratch) {
    return error;
  }

  const cleanupError = await removeScratchDirectory(agentDirectory, assignmentId);

  if (cleanupError === undefined) {
    return error;
  }

  return new Error(
    `${errorMessage(error)} Also failed to remove the worker scratch folder: ${cleanupError}`,
    { cause: error },
  );
};
