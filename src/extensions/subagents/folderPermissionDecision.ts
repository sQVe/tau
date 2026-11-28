export type PermissionEntryKind = 'directory' | 'file' | 'symlink' | 'other';

export interface PermissionEntryFacts {
  kind: PermissionEntryKind;
  mode: number;
  ownerId: number;
  device: number;
  processOwnerId: number | undefined;
  rootDevice: number;
}

export type PermissionDecision =
  | { action: 'repair'; mode: number }
  | { action: 'descend' }
  | { action: 'skip' };

export const isPermissionDenied = (code: string | undefined): boolean =>
  code === 'EACCES' || code === 'EPERM';

const ownerAccessMask = 0o700;
const permissionBits = 0o7777;

const hasOwnerAccess = (mode: number): boolean => (mode & ownerAccessMask) === ownerAccessMask;

const isOwnedByProcess = (facts: PermissionEntryFacts): boolean =>
  facts.ownerId === facts.processOwnerId;

const isOnRootDevice = (facts: PermissionEntryFacts): boolean => facts.device === facts.rootDevice;

const isRepairableDirectory = (facts: PermissionEntryFacts): boolean =>
  facts.kind === 'directory' && isOwnedByProcess(facts) && isOnRootDevice(facts);

export const decidePermissionRepair = (facts: PermissionEntryFacts): PermissionDecision => {
  if (!isRepairableDirectory(facts)) {
    return { action: 'skip' };
  }

  if (hasOwnerAccess(facts.mode)) {
    return { action: 'descend' };
  }

  return { action: 'repair', mode: (facts.mode & permissionBits) | ownerAccessMask };
};

const mountEscapes: Readonly<Record<string, string>> = {
  '\\040': ' ',
  '\\011': '\t',
  '\\012': '\n',
  '\\134': '\\',
};

const decodeMountPoint = (field: string): string =>
  field.replaceAll(/\\(?:040|011|012|134)/gu, (escape) => mountEscapes[escape] ?? escape);

// Field 5 of each mountinfo line is the mount point, with spaces and control characters escaped.
// A row that cannot be read would hide a mount, so it refuses instead of reporting no mounts.
export const parseMountPoints = (mountinfo: string): string[] =>
  mountinfo.split('\n').flatMap((line) => {
    if (line.trim() === '') {
      return [];
    }

    const field = line.split(' ')[4];

    if (field === undefined || field === '') {
      throw new Error(`Unreadable mountinfo row: ${line}`);
    }

    return [decodeMountPoint(field)];
  });

export const mountPointInside = (
  folder: string,
  mountPoints: readonly string[],
): string | undefined =>
  mountPoints.find((mount) => mount === folder || mount.startsWith(`${folder}/`));
