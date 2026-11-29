import type { ShellCommand, ShellRedirection } from '../../shell/shell.js';

export type StreamTarget =
  | { kind: 'terminal' }
  | { kind: 'file'; path: string }
  | { kind: 'text'; text: string }
  | { kind: 'closed' }
  | { kind: 'unknown' };

// The target of every descriptor the shell redirects. A descriptor the table does not name is the
// terminal for stdout and stderr, and unresolved for any other descriptor.
export type Streams = Map<number, StreamTarget>;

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

export const isDescriptor = (target: string): boolean => /^\d+$/u.test(target) || target === '-';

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
  const writesVisibleFile = stderr.kind === 'file' && !isDevNull(stderr.path);

  return stderr.kind === 'terminal' || writesVisibleFile;
};

export const discardsTarget = (target: StreamTarget | undefined): boolean => {
  if (target?.kind === 'closed') {
    return true;
  }

  return target?.kind === 'file' && isDevNull(target.path);
};

export const discardsStderr = (streams: Streams): boolean => discardsTarget(targetOf(streams, 2));

const fileTarget = (path: string): StreamTarget => ({ kind: 'file', path });

const duplicatedTarget = (streams: Streams, target: string): StreamTarget => {
  if (target === '-') {
    return { kind: 'closed' };
  }

  if (!/^\d+$/u.test(target)) {
    return unknownTarget;
  }

  return targetOf(streams, Number(target));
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

  const file = fileTarget(target);

  if (descriptor === 1 && fileDescriptor === undefined) {
    streams.set(1, file);
    streams.set(2, file);

    return;
  }

  // Bash refuses a numbered `>&` to a file, so this stream is neither a log nor a discard.
  streams.set(descriptor, unknownTarget);
};

// `<`, `<<<`, and `<>` name an input the shell reads, and `<&` duplicates an input descriptor.
const applyInputRedirection = (streams: Streams, redirection: ShellRedirection): void => {
  const { fileDescriptor, operator, target } = redirection;
  const descriptor = fileDescriptor ?? 0;

  if (operator === '<' || operator === '<>') {
    streams.set(descriptor, fileTarget(target));
  } else if (operator === '<<<') {
    streams.set(descriptor, { kind: 'text', text: target });
  } else {
    applyAmpersand(streams, fileDescriptor, 0, target);
  }
};

const applyRedirection = (streams: Streams, redirection: ShellRedirection): void => {
  const { fileDescriptor, operator, target } = redirection;

  if (operator === '&>' || operator === '&>>') {
    const file = fileTarget(target);

    streams.set(1, file);
    streams.set(2, file);
  } else if (operator === '>' || operator === '>>' || operator === '>|') {
    streams.set(fileDescriptor ?? 1, fileTarget(target));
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
    applyRedirection(streams, redirection);
  }

  return streams;
};
