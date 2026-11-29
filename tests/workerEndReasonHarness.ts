import { readFile } from 'node:fs/promises';

import { parseEntries } from '../src/improvement/transcript.js';
import { isRecord, text } from '../src/schema/schema.js';

const reasonLimit = 400;

const flattened = (value: string): string => value.replace(/\s+/gu, ' ').trim();

const limited = (value: string): string =>
  value.length <= reasonLimit ? value : `${value.slice(0, reasonLimit)}...`;

const firstText = (content: unknown): string | undefined => {
  if (typeof content === 'string') {
    return content;
  }

  if (!Array.isArray(content)) {
    return undefined;
  }

  for (const block of content) {
    if (isRecord(block) && block['type'] === 'text' && typeof block['text'] === 'string') {
      return block['text'];
    }
  }

  return undefined;
};

const failedStopReason = (value: unknown): string | undefined => {
  const reason = text(value);

  return reason === 'error' || reason === 'aborted' ? reason : undefined;
};

const messageReason = (message: Record<string, unknown>): string | undefined => {
  const stopped = failedStopReason(message['stopReason']);

  if (message['role'] === 'assistant' && stopped !== undefined) {
    const detail = text(message['errorMessage']);

    return detail === undefined
      ? `A run ended with ${stopped}.`
      : `A run ended with ${stopped}: ${detail}`;
  }

  if (message['role'] !== 'toolResult' || message['isError'] !== true) {
    return undefined;
  }

  const tool = text(message['toolName']) ?? 'tool';
  const detail = firstText(message['content']);

  return detail === undefined ? `Its ${tool} call failed.` : `Its ${tool} call failed: ${detail}`;
};

const entryReason = (entry: unknown): string | undefined => {
  if (!isRecord(entry) || entry['type'] !== 'message' || !isRecord(entry['message'])) {
    return undefined;
  }

  return messageReason(entry['message']);
};

const isMessageEntry = (entry: unknown): boolean => isRecord(entry) && entry['type'] === 'message';

const noTurnReason = 'Its session holds no message, so it stopped before its first turn.';

const unreadableReason = 'Its session file holds no readable message.';

// Report the last failure in the session: the run either stopped on it or recovered from it before
// the worker ended.
export const workerEndReason = (sessionText: string): string | undefined => {
  const { entries, malformedLines } = parseEntries(sessionText);

  const failure = entries
    .toReversed()
    .map(entryReason)
    .find((reason) => reason !== undefined);

  if (failure !== undefined) {
    return limited(flattened(failure));
  }

  if (entries.some(isMessageEntry)) {
    return undefined;
  }

  const turnReason = malformedLines === 0 ? noTurnReason : unreadableReason;

  return turnReason;
};

export const readWorkerEndReason = async (sessionFile: string): Promise<string | undefined> => {
  try {
    return workerEndReason(await readFile(sessionFile, 'utf8'));
  } catch {
    return undefined;
  }
};
