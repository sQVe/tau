import { readFile } from 'node:fs/promises';

import { isRecord, text } from '../src/schema/schema.js';

// One session line can hold a long tool refusal, and the failure message stays readable only when
// the reason does not bury the rest of it.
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
      ? `Its last run ended with ${stopped}.`
      : `Its last run ended with ${stopped}: ${detail}`;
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

// Report the last failure in the session: the run either stopped on it or recovered from it before
// the worker ended.
export const workerEndReason = (sessionText: string): string | undefined => {
  let sawMessage = false;

  for (const line of sessionText.split('\n').toReversed()) {
    if (line.trim() === '') {
      continue;
    }

    let entry: unknown;

    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }

    sawMessage ||= isMessageEntry(entry);

    const reason = entryReason(entry);

    if (reason !== undefined) {
      return limited(flattened(reason));
    }
  }

  return sawMessage ? undefined : noTurnReason;
};

// A diagnostic never hides the failure it explains, so an unreadable session file gives no reason.
export const readWorkerEndReason = async (sessionFile: string): Promise<string | undefined> => {
  try {
    return workerEndReason(await readFile(sessionFile, 'utf8'));
  } catch {
    return undefined;
  }
};
