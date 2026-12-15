import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { ExtensionContext, ExtensionToolContext } from '@earendil-works/pi-coding-agent';
import { expect, it, onTestFinished, vi } from 'vitest';

import architectExtension from '../src/extensions/architect/architect.js';
import { createHandoverTool } from '../src/extensions/handover/tool.js';
import { isRecord } from '../src/schema/schema.js';
import { sessionContext } from './architectSessionContext.js';
import { fakeExtensionApi } from './extensionApi.js';
import { createTemporaryRepository } from './gitRepository.js';
import { createHcFake } from './hcFake.js';
import type { HcFake } from './hcFake.js';
import {
  advertiseInbox,
  forgetAcceptCheck,
  savedTexts,
  startHandoverReceiver,
} from './inboxReceiverHarness.js';
import { temporaryDirectory } from './temporaryDirectoryHarness.js';

type FakeApi = ReturnType<typeof fakeExtensionApi>;

type HandoverOutcome = { kind: 'blocked'; reason: string } | { kind: 'ran'; details: unknown };

const runHandlers = async (
  fake: FakeApi,
  name: string,
  context: ExtensionContext,
  event: Record<string, unknown> = {},
): Promise<unknown[]> => {
  const results: unknown[] = [];

  for (const handler of fake.handlers.get(name) ?? []) {
    results.push(await handler({ type: name, ...event } as never, context));
  }

  return results;
};

const blockReason = (results: unknown[]): string | undefined => {
  for (const result of results) {
    if (isRecord(result) && result['block'] === true) {
      return String(result['reason']);
    }
  }

  return undefined;
};

// Runs one handover call the way Pi does: the tool runs only when no tool_call handler blocks it,
// and its result reaches the tool_result handlers.
const callHandoverTool = async (
  fake: FakeApi,
  hc: HcFake,
  root: string,
  context: ExtensionContext,
  input: { action: 'send'; terminal: string; file: string; final?: boolean },
): Promise<HandoverOutcome> => {
  const callResults = await runHandlers(fake, 'tool_call', context, {
    toolName: 'handover',
    input,
  });

  const reason = blockReason(callResults);

  if (reason !== undefined) {
    return { kind: 'blocked', reason };
  }

  const result = await createHandoverTool({ ...hc, cwd: root }).execute(
    'call',
    input,
    undefined,
    undefined,
    context as unknown as ExtensionToolContext,
  );

  await runHandlers(fake, 'tool_result', context, {
    toolName: 'handover',
    input,
    details: result.details,
  });

  return { kind: 'ran', details: result.details };
};

const startVisibleArchitect = async (leadTerminal: string) => {
  vi.stubEnv('TAU_ROLE', 'architect');
  vi.stubEnv('TAU_ARCHITECT_ASK', '');
  vi.stubEnv('TAU_ARCHITECT_CLAIM', '');
  vi.stubEnv('TAU_ARCHITECT_HANDOFF_ROOT', '');
  vi.stubEnv('HC_TERMINAL_ID', 't-architect');
  vi.stubEnv('TAU_LEAD_TERMINAL', leadTerminal);

  onTestFinished(() => {
    vi.unstubAllEnvs();
    forgetAcceptCheck('architect-ask');
  });

  const root = await createTemporaryRepository(onTestFinished);
  const hc = createHcFake();
  const fake = fakeExtensionApi({ exec: hc.exec });
  const { context, shutdown } = sessionContext(root);

  architectExtension(fake.pi);
  await runHandlers(fake, 'session_start', context);

  onTestFinished(async () => {
    await runHandlers(fake, 'session_shutdown', context, { reason: 'quit' });
  });

  return { root, hc, fake, context, shutdown };
};

const startReceiver = async (hc: HcFake, terminal: string) => {
  const receiver = await startHandoverReceiver(
    onTestFinished,
    temporaryDirectory(onTestFinished, `tau-architect-${terminal}-`),
    terminal,
    { sessionId: `session-${terminal}`, outsideSlot: true },
  );

  advertiseInbox(hc, terminal, receiver.path);

  return receiver;
};

const writeHandoverFile = async (root: string, name: string, text: string): Promise<string> => {
  const directory = join(root, '.tau', 'handovers');
  const file = join(directory, name);

  await mkdir(directory, { recursive: true });
  await writeFile(file, text);

  return file;
};

it('a visible architect refuses a handover to another terminal and queues one to its current lead', async () => {
  const { root, hc, fake, context, shutdown } = await startVisibleArchitect('t2');
  const t1 = await startReceiver(hc, 't1');
  const t2 = await startReceiver(hc, 't2');
  const progress = await writeHandoverFile(root, 'progress.md', 'Progress: working.\n');
  const note = await writeHandoverFile(root, 'note.md', 'Final: done.\n');

  const wrongTarget = await callHandoverTool(fake, hc, root, context, {
    action: 'send',
    terminal: 't1',
    file: note,
  });

  expect(wrongTarget).toMatchObject({ kind: 'blocked' });

  const reason = wrongTarget.kind === 'blocked' ? wrongTarget.reason : '';

  expect(reason).toContain('t1');
  expect(reason).toContain('t2');
  expect(t1.savedRecords()).toEqual([]);
  expect(t2.savedRecords()).toEqual([]);

  const nonFinal = await callHandoverTool(fake, hc, root, context, {
    action: 'send',
    terminal: 't2',
    file: progress,
  });

  expect(nonFinal).toMatchObject({ kind: 'ran', details: { status: 'queued', terminal: 't2' } });
  expect(await savedTexts(t2)).toEqual(['Progress: working.\n']);
  expect(shutdown).not.toHaveBeenCalled();

  const final = await callHandoverTool(fake, hc, root, context, {
    action: 'send',
    terminal: 't2',
    file: note,
    final: true,
  });

  expect(final).toMatchObject({ kind: 'ran', details: { status: 'queued', terminal: 't2' } });
  expect((await savedTexts(t2)).toSorted()).toEqual(['Final: done.\n', 'Progress: working.\n']);
  expect(t1.savedRecords()).toEqual([]);
  expect(shutdown).toHaveBeenCalledTimes(1);
});
