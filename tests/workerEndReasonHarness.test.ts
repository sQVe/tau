import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, it, onTestFinished } from 'vitest';

import { temporaryDirectory } from './temporaryDirectoryHarness.js';
import { readWorkerEndReason, workerEndReason } from './workerEndReasonHarness.js';

const sessionText = (entries: readonly unknown[]): string =>
  entries.map((entry) => JSON.stringify(entry)).join('\n');

const message = (fields: Record<string, unknown>): unknown => ({
  type: 'message',
  message: fields,
});

const recorded = (entry: unknown, timestamp: string): unknown => ({
  ...(entry as object),
  timestamp,
});

const failure = (fields: Record<string, unknown>): unknown =>
  message({ role: 'toolResult', toolName: 'bash', isError: true, content: [], ...fields });

const runError = (errorMessage: string): unknown =>
  message({ role: 'assistant', stopReason: 'error', errorMessage });

const table = [
  {
    name: 'names the error of the last run',
    session: sessionText([runError('No more faux responses queued')]),
    since: 0,
    reason: 'Last failure in its session: a run ended with error: No more faux responses queued.',
  },
  {
    name: 'names an aborted run without an error message',
    session: sessionText([message({ role: 'assistant', stopReason: 'aborted' })]),
    since: 0,
    reason: 'Last failure in its session: a run ended with aborted.',
  },
  {
    name: 'skips a blank error message',
    session: sessionText([runError('   ')]),
    since: 0,
    reason: 'Last failure in its session: a run ended with error.',
  },
  {
    name: 'names a failed tool call whose name is blank',
    session: sessionText([failure({ toolName: ' ' })]),
    since: 0,
    reason: 'Last failure in its session: its tool call failed.',
  },
  {
    name: 'names a failed tool call with its text',
    session: sessionText([
      failure({
        toolName: 'subagent_report',
        content: [{ type: 'text', text: 'Report refused: no passing full check record.' }],
      }),
    ]),
    since: 0,
    reason:
      'Last failure in its session: its subagent_report call failed: Report refused: no passing full check record.',
  },
  {
    name: 'names a failed tool call without text',
    session: sessionText([failure({ content: [] })]),
    since: 0,
    reason: 'Last failure in its session: its bash call failed.',
  },
  {
    name: 'skips a blank text block and keeps the detail after it',
    session: sessionText([
      failure({
        content: [
          { type: 'text', text: '   ' },
          { type: 'text', text: 'the real detail' },
        ],
      }),
    ]),
    since: 0,
    reason: 'Last failure in its session: its bash call failed: the real detail.',
  },
  {
    name: 'keeps the last failure of the session',
    session: sessionText([runError('the first failure'), failure({ content: 'the second' })]),
    since: 0,
    reason: 'Last failure in its session: its bash call failed: the second.',
  },
  {
    name: 'keeps a failure the worker recovered from',
    session: sessionText([
      failure({ content: 'the recovered failure' }),
      message({
        role: 'assistant',
        stopReason: 'stop',
        content: [{ type: 'text', text: 'Done.' }],
      }),
    ]),
    since: 0,
    reason: 'Last failure in its session: its bash call failed: the recovered failure.',
  },
  {
    name: 'ignores a failure recorded before the assignment',
    session: sessionText([
      recorded(failure({ content: 'the earlier assignment' }), '2026-01-01T00:00:00.000Z'),
      recorded(failure({ content: 'the current assignment' }), '2026-01-02T00:00:00.000Z'),
    ]),
    since: Date.parse('2026-01-02T00:00:00.000Z'),
    reason: 'Last failure in its session: its bash call failed: the current assignment.',
  },
  {
    name: 'reads the session state from the whole file, not from the assignment window',
    session: sessionText([
      recorded(
        message({
          role: 'assistant',
          stopReason: 'stop',
          content: [{ type: 'text', text: 'Done.' }],
        }),
        '2026-01-01T00:00:00.000Z',
      ),
    ]),
    since: Date.parse('2026-01-02T00:00:00.000Z'),
    reason: undefined,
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
    since: 0,
    reason: undefined,
  },
  {
    name: 'names a session that never took a turn',
    session: sessionText([{ type: 'session', version: 3, id: 'one' }]),
    since: 0,
    reason: 'Its session holds no message, so it stopped before its first turn.',
  },
  {
    name: 'names a session whose lines are unreadable',
    session: 'not a session',
    since: 0,
    reason: 'Its session file holds no readable message.',
  },
  {
    name: 'names a session whose message payload is unreadable',
    session: sessionText([{ type: 'message', message: 'broken' }]),
    since: 0,
    reason: 'Its session file holds no readable message.',
  },
  {
    name: 'skips a malformed line',
    session: `{'not json'}\n${JSON.stringify(runError('readable'))}`,
    since: 0,
    reason: 'Last failure in its session: a run ended with error: readable.',
  },
  {
    name: 'flattens the reason to one line',
    session: sessionText([runError('line one\n\nline two')]),
    since: 0,
    reason: 'Last failure in its session: a run ended with error: line one line two.',
  },
  {
    name: 'removes control characters from the reason',
    session: sessionText([runError('\u001b[31mred\u001b[0m failure')]),
    since: 0,
    reason: 'Last failure in its session: a run ended with error: red failure.',
  },
] as const;

it.each(table)('$name', ({ session, since, reason }) => {
  expect(workerEndReason(session, since)).toBe(reason);
});

it('shortens a long reason and keeps its start', () => {
  const reason = workerEndReason(sessionText([runError('x'.repeat(1000))]), 0);

  expect(reason?.startsWith('Last failure in its session: a run ended with error: xxx')).toBe(true);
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

  await expect(readWorkerEndReason(file, 0)).resolves.toBe(
    'Last failure in its session: a run ended with error: the saved failure.',
  );
});

it('gives no reason for a missing session file', async () => {
  const directory = temporaryDirectory(onTestFinished, 'tau-worker-end-reason-');

  await expect(readWorkerEndReason(join(directory, 'missing.jsonl'), 0)).resolves.toBeUndefined();
});

it('names a session path it cannot read', async () => {
  const directory = temporaryDirectory(onTestFinished, 'tau-worker-end-reason-');

  await expect(readWorkerEndReason(directory, 0)).resolves.toContain(
    'Its session file could not be read:',
  );
});

it('names a saved session file whose lines are unreadable', async () => {
  await expect(readWorkerEndReason(sessionFile('not a session'), 0)).resolves.toBe(
    'Its session file holds no readable message.',
  );
});
