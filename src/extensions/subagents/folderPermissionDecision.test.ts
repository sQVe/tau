import { expect, it } from 'vitest';

import {
  decidePermissionRepair,
  isPermissionDenied,
  mountPointInside,
  parseMountPoints,
} from './folderPermissionDecision.js';
import type { PermissionDecision, PermissionEntryFacts } from './folderPermissionDecision.js';

const processOwnerId = 1000;
const rootDevice = 7;

const facts = (overrides: Partial<PermissionEntryFacts>): PermissionEntryFacts => ({
  kind: 'directory',
  mode: 0o755,
  ownerId: processOwnerId,
  device: rootDevice,
  processOwnerId,
  rootDevice,
  ...overrides,
});

const decisions: { name: string; entry: PermissionEntryFacts; decision: PermissionDecision }[] = [
  { name: 'a file', entry: facts({ kind: 'file', mode: 0o444 }), decision: { action: 'skip' } },
  { name: 'a symlink', entry: facts({ kind: 'symlink' }), decision: { action: 'skip' } },
  { name: 'another entry type', entry: facts({ kind: 'other' }), decision: { action: 'skip' } },
  {
    name: 'a directory owned by someone else',
    entry: facts({ ownerId: processOwnerId + 1 }),
    decision: { action: 'skip' },
  },
  {
    name: 'a directory on another device',
    entry: facts({ device: rootDevice + 1 }),
    decision: { action: 'skip' },
  },
  {
    name: 'a directory with an unknown process owner',
    entry: facts({ processOwnerId: undefined }),
    decision: { action: 'skip' },
  },
  {
    name: 'an owned directory without owner access',
    entry: facts({ mode: 0o555 }),
    decision: { action: 'repair', mode: 0o755 },
  },
  {
    name: 'an owned directory that keeps its setgid bit',
    entry: facts({ mode: 0o2555 }),
    decision: { action: 'repair', mode: 0o2755 },
  },
  {
    name: 'an owned directory with owner access',
    entry: facts({ mode: 0o700 }),
    decision: { action: 'descend' },
  },
];

it.each(decisions)('decides $name', ({ entry, decision }) => {
  expect(decidePermissionRepair(entry)).toEqual(decision);
});

const permissionCodes: { code: string | undefined; denied: boolean }[] = [
  { code: 'EACCES', denied: true },
  { code: 'EPERM', denied: true },
  { code: 'ENOENT', denied: false },
  { code: undefined, denied: false },
];

it.each(permissionCodes)('treats $code as a permission denial: $denied', ({ code, denied }) => {
  expect(isPermissionDenied(code)).toBe(denied);
});

it('decodes every mount point escape', () => {
  const line = String.raw`1 0 8:1 / /a\040b\011c\012d\134e rw - ext4 /dev/sda1 rw`;

  expect(parseMountPoints(line)).toEqual(['/a b\tc\nd\\e']);
});

const parseCases: { name: string; mountinfo: string; mountPoints: string[] }[] = [
  { name: 'an empty mountinfo', mountinfo: '', mountPoints: [] },
  {
    name: 'a row with an empty mount point',
    mountinfo: '1 0 8:1 /  rw - ext4 /dev/sda1 rw',
    mountPoints: [],
  },
];

it.each(parseCases)('parses $name as no mount points', ({ mountinfo, mountPoints }) => {
  expect(parseMountPoints(mountinfo)).toEqual(mountPoints);
});

const mountCases: {
  name: string;
  mountinfo: string;
  folder: string;
  mount: string | undefined;
}[] = [
  { name: 'an empty mount list', mountinfo: '', folder: '/a/b', mount: undefined },
  {
    name: 'the folder itself',
    mountinfo: '1 0 8:1 / /a/b rw - ext4 /dev/sda1 rw',
    folder: '/a/b',
    mount: '/a/b',
  },
  {
    name: 'a nested mount',
    mountinfo: '1 0 8:1 / /a/b/c rw - ext4 /dev/sda1 rw',
    folder: '/a/b',
    mount: '/a/b/c',
  },
  {
    name: 'a sibling with a shared prefix',
    mountinfo: '1 0 8:1 / /a/b2 rw - ext4 /dev/sda1 rw',
    folder: '/a/b',
    mount: undefined,
  },
  {
    name: 'the filesystem root',
    mountinfo: '1 0 8:1 / / rw - ext4 /dev/sda1 rw',
    folder: '/a/b',
    mount: undefined,
  },
  {
    name: 'an escaped space',
    mountinfo: String.raw`1 0 8:1 / /a/b/with\040space rw - ext4 /dev/sda1 rw`,
    folder: '/a/b',
    mount: '/a/b/with space',
  },
];

it.each(mountCases)('finds $name', ({ mountinfo, folder, mount }) => {
  expect(mountPointInside(folder, parseMountPoints(mountinfo))).toBe(mount);
});
