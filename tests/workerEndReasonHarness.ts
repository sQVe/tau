import { readFile } from 'node:fs/promises';

import { errorMessage, isMissingFile } from '../src/errors.js';
import { parseEntries } from '../src/improvement/transcript.js';
import { isRecord, text } from '../src/schema/schema.js';
import { sanitizeSingleLine } from '../src/terminalText.js';

const reasonLimit = 400;

const flattened = (value: string): string => sanitizeSingleLine(value).replace(/\s+/gu, ' ').trim();

const limited = (value: string): string =>
  value.length <= reasonLimit ? value : `${value.slice(0, reasonLimit)}...`;

const firstText = (content: unknown): string | undefined => {
  if (typeof content === 'string') {
    return content.trim() === '' ? undefined : content;
  }

  if (!Array.isArray(content)) {
    return undefined;
  }

  for (const block of content) {
    if (!isRecord(block) || block['type'] !== 'text' || typeof block['text'] !== 'string') {
      continue;
    }

    if (block['text'].trim() !== '') {
      return block['text'];
    }
  }

  return undefined;
};

const failedStopReason = (value: unknown): string | undefined => {
  const reason = text(value);

  return reason === 'error' || reason === 'aborted' ? reason : undefined;
};

const filledText = (value: unknown): string | undefined => {
  const detail = text(value)?.trim();

  return detail === undefined || detail === '' ? undefined : detail;
};

const failureText = (message: Record<string, unknown>): string | undefined => {
  const stopped = failedStopReason(message['stopReason']);

  if (message['role'] === 'assistant' && stopped !== undefined) {
    const detail = filledText(message['errorMessage']);

    return detail === undefined
      ? `a run ended with ${stopped}`
      : `a run ended with ${stopped}: ${detail}`;
  }

  if (message['role'] !== 'toolResult' || message['isError'] !== true) {
    return undefined;
  }

  const tool = filledText(message['toolName']) ?? 'tool';
  const detail = firstText(message['content']);

  return detail === undefined ? `its ${tool} call failed` : `its ${tool} call failed: ${detail}`;
};

const isMessageEntry = (entry: unknown): entry is Record<string, unknown> =>
  isRecord(entry) && entry['type'] === 'message';

const readableMessage = (entry: unknown): Record<string, unknown> | undefined => {
  if (!isMessageEntry(entry)) {
    return undefined;
  }

  return isRecord(entry['message']) ? entry['message'] : undefined;
};

const entryFailure = (entry: unknown): string | undefined => {
  const message = readableMessage(entry);

  return message === undefined ? undefined : failureText(message);
};

// Pi writes one ISO timestamp per entry, and a follow-up assignment continues its source's session.
const recordedAt = (entry: unknown): number => {
  const stamp = isRecord(entry) ? text(entry['timestamp']) : undefined;

  return stamp === undefined ? 0 : Date.parse(stamp);
};

const sentence = (failure: string): string => {
  const line = flattened(failure).replace(/\.+$/u, '');

  return `Last failure in its session: ${limited(line)}.`;
};

const noTurnReason = 'Its session holds no message, so it stopped before its first turn.';

const unreadableReason = 'Its session file holds no readable message.';

export const workerEndReason = (sessionText: string, since: number): string | undefined => {
  const { entries, malformedLines } = parseEntries(sessionText);
  const recorded = entries.filter((entry) => recordedAt(entry) >= since);

  const failure = recorded
    .toReversed()
    .map(entryFailure)
    .find((reason) => reason !== undefined);

  if (failure !== undefined) {
    return sentence(failure);
  }

  const sawMessage = entries.some(isMessageEntry);
  const sawReadableMessage = entries.some((entry) => readableMessage(entry) !== undefined);

  if (sawReadableMessage) {
    return undefined;
  }

  return sawMessage || malformedLines > 0 ? unreadableReason : noTurnReason;
};

export const readWorkerEndReason = async (
  sessionFile: string,
  since: number,
): Promise<string | undefined> => {
  let sessionText: string;

  try {
    sessionText = await readFile(sessionFile, 'utf8');
  } catch (error) {
    return isMissingFile(error)
      ? undefined
      : `Its session file could not be read: ${errorMessage(error)}`;
  }

  return workerEndReason(sessionText, since);
};
