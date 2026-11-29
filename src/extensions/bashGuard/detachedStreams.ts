import { isDevNull, targetOf } from '../../shell/shellStreams.js';
import type { StreamTarget, Streams } from '../../shell/shellStreams.js';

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
