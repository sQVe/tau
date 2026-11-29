import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, it, onTestFinished } from 'vitest';

import { temporaryDirectory } from './temporaryDirectoryHarness.js';
import { readWorkerEndReason, workerEndReason } from './workerEndReason.js';

const sessionText = (entries: readonly unknown[]): string =>
  entries.map((entry) => JSON.stringify(entry)).join('\n');

const message = (fields: Record<string, unknown>): unknown => ({
  type: 'message',
  message: fields,
});

const failure = (fields: Record<string, unknown>): unknown =>
  message({ role: 'toolResult', toolName: 'bash', isError: true, content: [], ...fields });

const runError = (errorMessage: string): unknown =>
  message({ role: 'assistant', stopReason: 'error', errorMessage });

const table = [
  {
    name: 'names the error of the last run',
    session: sessionText([runError('No more faux responses queued')]),
    reason: 'Its last run ended with error: No more faux responses queued',
  },
  {
    name: 'names an aborted run without an error message',
    session: sessionText([message({ role: 'assistant', stopReason: 'aborted' })]),
    reason: 'Its last run ended with aborted.',
  },
  {
    name: 'names a failed tool call with its text',
    session: sessionText([
      failure({
        toolName: 'subagent_report',
        content: [{ type: 'text', text: 'Report refused: no passing full check record.' }],
      }),
    ]),
    reason: 'Its subagent_report call failed: Report refused: no passing full check record.',
  },
  {
    name: 'names a failed tool call without text',
    session: sessionText([failure({ content: [] })]),
    reason: 'Its bash call failed.',
  },
  {
    name: 'keeps the last failure of the session',
    session: sessionText([runError('the first failure'), failure({ content: 'the second' })]),
    reason: 'Its bash call failed: the second',
  },
  {
    name: 'ignores a run that ended well',
    session: sessionText([
      message({ role: 'user', content: 'Start the assigned work.' }),
      message({
        role: 'assistant',
        stopReason: 'stop',
        content: [{ type: 'text', text: 'Done.' }],
      }),
      message({ role: 'toolResult', toolName: 'bash', content: [], isError: false }),
    ]),
    reason: undefined,
  },
  {
    name: 'names a session that never took a turn',
    session: sessionText([{ type: 'session', version: 3, id: 'one' }]),
    reason: 'Its session holds no message, so it stopped before its first turn.',
  },
  {
    name: 'skips a malformed line',
    session: `{'not json'}\n${JSON.stringify(runError('readable'))}`,
    reason: 'Its last run ended with error: readable',
  },
  {
    name: 'flattens the reason to one line',
    session: sessionText([runError('line one\n\nline two')]),
    reason: 'Its last run ended with error: line one line two',
  },
] as const;

it.each(table)('$name', ({ session, reason }) => {
  expect(workerEndReason(session)).toBe(reason);
});

it('shortens a long reason and keeps its start', () => {
  const reason = workerEndReason(sessionText([runError('x'.repeat(1000))]));

  expect(reason?.startsWith('Its last run ended with error: xxx')).toBe(true);
  expect(reason?.endsWith('...')).toBe(true);
  expect(reason?.length).toBeLessThan(500);
});

const sessionFile = (text: string): string => {
  const directory = temporaryDirectory(onTestFinished, 'tau-worker-end-reason-');
  const file = join(directory, 'session.jsonl');

  writeFileSync(file, text);

  return file;
};

it('reads the reason from a saved session file', async () => {
  const file = sessionFile(sessionText([runError('the saved failure')]));

  await expect(readWorkerEndReason(file)).resolves.toBe(
    'Its last run ended with error: the saved failure',
  );
});

it('gives no reason for a missing session file', async () => {
  const directory = temporaryDirectory(onTestFinished, 'tau-worker-end-reason-');

  await expect(readWorkerEndReason(join(directory, 'missing.jsonl'))).resolves.toBeUndefined();
});

it('gives no reason for a session file without entries', async () => {
  await expect(readWorkerEndReason(sessionFile('not a session'))).resolves.toBe(
    'Its session holds no message, so it stopped before its first turn.',
  );
});
