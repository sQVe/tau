import { expect, it } from 'vitest';

import {
  abandonedSnapshotNoticeText,
  decideAbandonedSnapshotNotice,
} from './abandonedSnapshotNotice.js';

const folder = '/agent/tmp/tau-worker-packages/launch-a';

const message =
  'Could not remove temporary folder /agent/tmp/tau-worker-packages/launch-a: it holds the mount point /agent/tmp/tau-worker-packages/launch-a/mounted. Unmount it before deleting the folder by hand.';

const table: {
  name: string;
  facts: { folder: string; message: string | undefined };
  notice: { folder: string; message: string } | undefined;
}[] = [
  {
    name: 'names the snapshot folder and the cleanup message',
    facts: { folder, message },
    notice: { folder, message },
  },
  {
    name: 'reports nothing when the cleanup removed the folder',
    facts: { folder, message: undefined },
    notice: undefined,
  },
];

it.each(table.map((row) => [row.name, row] as const))('%s', (_name, { facts, notice }) => {
  expect(decideAbandonedSnapshotNotice(facts)).toEqual(notice);
});

it('prefixes the cleanup message with the abandoned install notice', () => {
  expect(abandonedSnapshotNoticeText(message)).toBe(
    `Abandoned worker package install kept its snapshot: ${message}`,
  );
});
