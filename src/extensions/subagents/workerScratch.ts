import type { Stats } from 'node:fs';
import { chmod, lstat, mkdir, readdir, realpath, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { errorCode, errorMessage, hasErrorCode, isMissingFile } from '../../errors.js';
import { decidePermissionRepair, isPermissionDenied } from './folderPermissionDecision.js';
import type { PermissionEntryKind } from './folderPermissionDecision.js';
import { assignmentShortId } from './workerName.js';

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
    throw new Error(`Temporary root ${rootName} is redirected. ${action} refused.`);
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

// A directory needs `u+w` for its entries to be deleted and `u+rx` to be listed, so a parent is
// repaired before its entries are read. Files, links, and other entries are never changed.
const repairPermissions = async (root: string): Promise<void> => {
  const rootEntry = await lstat(root);
  const processOwnerId = process.getuid?.();

  const visit = async (path: string): Promise<void> => {
    const entry = await lstat(path);

    const decision = decidePermissionRepair({
      kind: entryKind(entry),
      mode: entry.mode,
      ownerId: entry.uid,
      device: entry.dev,
      processOwnerId,
      rootDevice: rootEntry.dev,
    });

    if (decision.action === 'skip') {
      return;
    }

    if (decision.action === 'repair') {
      await chmod(path, decision.mode);
    }

    const names = await readdir(path);

    await Promise.all(names.map((name) => visit(join(path, name))));
  };

  await visit(root);
};

const removalFailureMessage = (folder: string, error: unknown): string =>
  `Could not remove temporary folder ${folder}: ${errorMessage(error)}. Fix its permissions and delete it by hand, for example: chmod -R u+w '${folder}' && rm -rf '${folder}'`;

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

  try {
    await rm(folder, { recursive: true, force: true });

    return undefined;
  } catch (error) {
    if (!isPermissionDenied(errorCode(error))) {
      return isMissingFile(error) ? undefined : errorMessage(error);
    }
  }

  try {
    await repairPermissions(folder);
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
