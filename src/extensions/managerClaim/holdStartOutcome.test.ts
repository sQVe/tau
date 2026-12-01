import { realpath } from 'node:fs/promises';

import { expect, it } from 'vitest';

import { readLiveLockHolder } from '../../fileLock/fileLock.js';
import {
  claimState,
  failedExecResult,
  recordingExec,
  seedClaim,
  startContext,
  waitForShutdown,
} from './fixtures/claim.js';
import { claimManagerOnStart } from './hold.js';

type Reason = 'startup' | 'reload';

it('exits when the holder terminal cannot be read', async ({ onTestFinished }) => {
  const { root } = await seedClaim(onTestFinished, { terminal: 't42' });
  const { exec } = recordingExec(() => failedExecResult);
  const { context, notices, shutdown } = startContext(root);

  claimManagerOnStart({ type: 'session_start', reason: 'startup' }, context, exec).catch(
    () => undefined,
  );

  await waitForShutdown(shutdown);

  expect(notices).toHaveLength(1);
  expect(notices[0]?.type).toBe('error');
  expect(notices[0]?.message).toContain(`Manager claim failed for ${root}:`);
  expect(notices[0]?.message).toContain('socket closed');
  expect(notices[0]?.message).toContain('This Pi exits.');
});

const outcomeCases: {
  name: string;
  reason: Reason;
  terminal: string | undefined;
  readFails: boolean;
  exits: boolean;
  detail: string;
}[] = [
  {
    name: 'a live pid-only holder on startup',
    reason: 'startup',
    terminal: undefined,
    readFails: false,
    exits: true,
    detail: 'This Pi exits.',
  },
  {
    name: 'a live pid-only holder on reload',
    reason: 'reload',
    terminal: undefined,
    readFails: false,
    exits: false,
    detail: 'This session holds no manager claim.',
  },
  {
    name: 'an unreadable holder terminal on startup',
    reason: 'startup',
    terminal: 't42',
    readFails: true,
    exits: true,
    detail: 'socket closed',
  },
  {
    name: 'an unreadable holder terminal on reload',
    reason: 'reload',
    terminal: 't42',
    readFails: true,
    exits: false,
    detail: 'socket closed',
  },
];

it.for(outcomeCases)('reports $name', async (row, { onTestFinished }) => {
  const { root } = await seedClaim(onTestFinished, { terminal: row.terminal });

  const { exec, calls } = recordingExec(() => {
    if (!row.readFails) {
      throw new Error('hc must not be read for a holder without a terminal address');
    }

    return failedExecResult;
  });

  const { context, notices, shutdown } = startContext(root);
  const running = claimManagerOnStart({ type: 'session_start', reason: row.reason }, context, exec);

  if (row.exits) {
    running.catch(() => undefined);

    await waitForShutdown(shutdown);
  } else {
    await running;
  }

  const expectedNoticeType = row.exits ? 'error' : 'warning';
  const expectedShutdownCalls = row.exits ? 1 : 0;
  const expectedCalls = row.readFails ? 1 : 0;

  const expectedPrefix = row.readFails
    ? `Manager claim failed for ${await realpath(root)}:`
    : `Checkout ${await realpath(root)} already has a manager:`;

  expect(shutdown).toHaveBeenCalledTimes(expectedShutdownCalls);
  expect(notices).toHaveLength(1);
  expect(notices[0]?.type).toBe(expectedNoticeType);
  expect(notices[0]?.message).toContain(expectedPrefix);
  expect(notices[0]?.message).toContain(row.detail);
  expect(claimState().held).toBeUndefined();
  expect(calls).toHaveLength(expectedCalls);
});

it.for([
  { name: 'a worker', role: 'worker', mode: 'tui' },
  { name: 'an architect', role: 'architect', mode: 'tui' },
  { name: 'an rpc session', role: 'lead', mode: 'rpc' },
] as const)('takes no claim for $name', async ({ role, mode }, { onTestFinished }) => {
  const { root, lockPath } = await seedClaim(onTestFinished, {
    role,
    terminal: undefined,
    token: 'old',
  });

  const { exec, calls } = recordingExec(() => {
    throw new Error('an ineligible session must not read hc');
  });

  const { context, notices, shutdown } = startContext(root, mode);

  await claimManagerOnStart({ type: 'session_start', reason: 'startup' }, context, exec);

  expect(shutdown).not.toHaveBeenCalled();
  expect(notices).toEqual([]);
  expect(calls).toEqual([]);
  expect(claimState().held).toBeUndefined();
  expect((await readLiveLockHolder(lockPath))?.token).toBe('old');
});
