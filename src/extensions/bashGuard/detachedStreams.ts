import type { ShellCommand, ShellRedirection } from '../../shell/shell.js';

type FileAccess = 'readOnly' | 'writable';

export type StreamTarget =
  | { kind: 'terminal' }
  | { kind: 'file'; path: string; access: FileAccess }
  | { kind: 'text'; text: string }
  | { kind: 'closed' }
  | { kind: 'unknown' };

// The target of every descriptor the shell redirects. A descriptor the table does not name is the
// terminal for stdout and stderr, and unresolved for any other descriptor.
export type Streams = Map<number, StreamTarget>;

type TargetRedirection = Extract<ShellRedirection, { target: string }>;
type HeredocRedirection = Extract<ShellRedirection, { operator: '<<' }>;

const devNull = '/dev/null';

export const terminal: StreamTarget = { kind: 'terminal' };
export const unknownTarget: StreamTarget = { kind: 'unknown' };

const terminalDescriptors = new Set([1, 2]);

// A path that names the null device through a different spelling, such as `/dev//null` or
// `/dev/../dev/null`, still discards the stream. A trailing slash names a directory instead.
const normalizeAbsolutePath = (path: string): string => {
  if (!path.startsWith('/')) {
    return path;
  }

  const segments: string[] = [];

  for (const segment of path.split('/')) {
    if (segment === '' || segment === '.') {
      continue;
    }

    if (segment === '..') {
      segments.pop();
    } else {
      segments.push(segment);
    }
  }

  const endsWithSeparator = path.endsWith('/') || path.endsWith('/.') || path.endsWith('/..');

  return `/${segments.join('/')}${endsWithSeparator ? '/' : ''}`;
};

export const isDevNull = (path: string): boolean => normalizeAbsolutePath(path) === devNull;

const numericDescriptorOf = (target: string): number | undefined =>
  /^\d+$/u.test(target) ? Number(target) : undefined;

export const isDescriptor = (target: string): boolean =>
  numericDescriptorOf(target) !== undefined || target === '-';

export const targetOf = (streams: Streams, fileDescriptor: number): StreamTarget => {
  const target = streams.get(fileDescriptor);

  if (target !== undefined) {
    return target;
  }

  return terminalDescriptors.has(fileDescriptor) ? terminal : unknownTarget;
};

// A stream with no redirection reaches the terminal, which is visible.
export const showsStderr = (streams: Streams): boolean => {
  const stderr = targetOf(streams, 2);

  const writesVisibleFile =
    stderr.kind === 'file' && stderr.access === 'writable' && !isDevNull(stderr.path);

  return stderr.kind === 'terminal' || writesVisibleFile;
};

// A here-string is backed by a read-only temporary file, so every write to it fails. A read-only
// file refuses every write, so it discards the stream whatever path it names.
export const discardsTarget = (target: StreamTarget): boolean => {
  if (target.kind === 'closed' || target.kind === 'text') {
    return true;
  }

  if (target.kind !== 'file') {
    return false;
  }

  return target.access === 'readOnly' || isDevNull(target.path);
};

export const discardsStderr = (streams: Streams): boolean => discardsTarget(targetOf(streams, 2));

const fileTarget = (path: string, access: FileAccess): StreamTarget => ({
  kind: 'file',
  path,
  access,
});

const duplicatedTarget = (streams: Streams, target: string): StreamTarget => {
  if (target === '-') {
    return { kind: 'closed' };
  }

  const descriptor = numericDescriptorOf(target);

  if (descriptor === undefined) {
    return unknownTarget;
  }

  return targetOf(streams, descriptor);
};

// `>&word` redirects both streams when word is a file, and duplicates one descriptor when word is a
// number or `-`.
const applyAmpersand = (
  streams: Streams,
  fileDescriptor: number | undefined,
  defaultDescriptor: number,
  target: string,
): void => {
  const descriptor = fileDescriptor ?? defaultDescriptor;

  if (isDescriptor(target)) {
    streams.set(descriptor, duplicatedTarget(streams, target));

    return;
  }

  const file = fileTarget(target, 'writable');

  if (descriptor === 1 && fileDescriptor === undefined) {
    streams.set(1, file);
    streams.set(2, file);

    return;
  }

  // Bash refuses a numbered `>&` to a file, so this stream is neither a log nor a discard.
  streams.set(descriptor, unknownTarget);
};

const applyInputRedirection = (streams: Streams, redirection: TargetRedirection): void => {
  const { fileDescriptor, operator, target } = redirection;
  const descriptor = fileDescriptor ?? 0;

  if (operator === '<') {
    streams.set(descriptor, fileTarget(target, 'readOnly'));
  } else if (operator === '<>') {
    streams.set(descriptor, fileTarget(target, 'writable'));
  } else if (operator === '<<<') {
    streams.set(descriptor, { kind: 'text', text: target });
  } else {
    applyAmpersand(streams, fileDescriptor, 0, target);
  }
};

const applyHeredoc = (
  streams: Streams,
  redirection: HeredocRedirection,
  heredocs: ShellCommand['heredocs'],
): void => {
  // A body the parser never filled, such as a heredoc inside a command substitution in an expanding
  // heredoc body, still redirects the descriptor, so the stream is unreadable instead of absent.
  const body = heredocs[redirection.heredoc]?.body;
  const target: StreamTarget = body === undefined ? unknownTarget : { kind: 'text', text: body };

  streams.set(redirection.fileDescriptor ?? 0, target);
};

const applyRedirection = (
  streams: Streams,
  redirection: ShellRedirection,
  heredocs: ShellCommand['heredocs'],
): void => {
  if (redirection.operator === '<<') {
    applyHeredoc(streams, redirection, heredocs);

    return;
  }

  const { fileDescriptor, operator, target } = redirection;

  if (operator === '&>' || operator === '&>>') {
    const file = fileTarget(target, 'writable');

    streams.set(1, file);
    streams.set(2, file);
  } else if (operator === '>' || operator === '>>' || operator === '>|') {
    streams.set(fileDescriptor ?? 1, fileTarget(target, 'writable'));
  } else if (operator === '>&') {
    applyAmpersand(streams, fileDescriptor, 1, target);
  } else {
    applyInputRedirection(streams, redirection);
  }
};

// `pipeStdout` is where the command's stdout goes when it writes into a pipeline, so a later
// `2>&1` duplicates the pipe target rather than the terminal.
export const streamsOf = (
  command: ShellCommand,
  inherited: Streams,
  pipeStdout?: StreamTarget,
): Streams => {
  const streams = new Map(inherited);

  if (pipeStdout !== undefined) {
    streams.set(1, pipeStdout);
  }

  for (const redirection of command.redirections) {
    applyRedirection(streams, redirection, command.heredocs);
  }

  return streams;
};
