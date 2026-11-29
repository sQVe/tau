import type { FailedRemoval } from './workerFolderSweep.js';

export interface SnapshotCleanupFacts {
  folder: string;
  message: string | undefined;
}

// A message means the cleanup kept the folder; no message means the folder is gone.
export const decideAbandonedSnapshotNotice = (
  facts: SnapshotCleanupFacts,
): FailedRemoval | undefined =>
  facts.message === undefined ? undefined : { folder: facts.folder, message: facts.message };

export const abandonedSnapshotNoticeText = (message: string): string =>
  `Abandoned worker package install kept its snapshot: ${message}`;
