import { realpath } from 'node:fs/promises';

import { expect, it, vi } from 'vitest';

import { createTemporaryRepository } from '../../../tests/gitRepository.js';
import { temporaryDirectory } from '../../../tests/temporaryDirectoryHarness.js';
import type { Exec } from '../../command.js';
import { holdFileLock, readLiveLockHolder } from '../../fileLock/fileLock.js';
import {
  claimPath,
  claimState,
  claimWorkspace,
  recordingExec,
  seedClaim,
  startContext,
  succeeded,
  terminalReply,
  terminalWith,
  terminalWithNullForeground,
  terminalWithoutForeground,
  waitForShutdown,
} from './fixtures/claim.js';
import type { ExecResult, HeldLock } from './fixtures/claim.js';
import { claimManagerOnStart } from './hold.js';

vi.mock(import('node:timers/promises'), async (importOriginal) => {
  const original = await importOriginal();
  const { immediateDelay } = await import('../../../tests/timerFake.js');

  return { ...original, setTimeout: immediateDelay };
});

// These tests run real Git and ps commands, so the budget covers their process time.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const readDeadlineMilliseconds = 5000;

// A real deadline names the missing read instead of leaving the outer test timeout to fire.
const awaitFirstRead = async (firstRead: Promise<undefined>): Promise<void> => {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const deadline = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => {
      resolve(false);
    }, readDeadlineMilliseconds);
  });

  try {
    const reached = await Promise.race([firstRead.then(() => true), deadline]);

    expect(reached, 'the claim reads the holder terminal before it backs off').toBe(true);
  } finally {
    clearTimeout(timer);
  }
};

const startClaim = async (
  root: string,
  exec: Exec,
  firstRead: Promise<undefined>,
): Promise<boolean> => {
  const { context } = startContext(root);

  const running = claimManagerOnStart({ type: 'session_start', reason: 'startup' }, context, exec);

  await awaitFirstRead(firstRead);

  return running.then(
    () => true,
    () => false,
  );
};

it('takes a plain hold when the adopted claim is released first', async ({ onTestFinished }) => {
  const { root, lockPath, held } = await seedClaim(onTestFinished, { terminal: 't42' });
  const outside = temporaryDirectory(onTestFinished, 'tau-manager-claim-outside-');
  const firstRead = Promise.withResolvers<undefined>();

  const exec: Exec = async () => {
    firstRead.resolve(undefined);
    await held.release();

    return succeeded(terminalReply(outside));
  };

  expect(await startClaim(root, exec, firstRead.promise)).toBe(true);
  expect(claimState().held?.root).toBe(root);
  expect(await readLiveLockHolder(lockPath)).toMatchObject({ pid: process.pid });
});

it('fails when the claim changes holders on every attempt', async ({ onTestFinished }) => {
  const { root, lockPath } = await claimWorkspace(onTestFinished);
  const outside = temporaryDirectory(onTestFinished, 'tau-manager-claim-outside-');
  const holds: HeldLock[] = [];
  const firstRead = Promise.withResolvers<undefined>();

  const replaceHolder = async (): Promise<void> => {
    const previous = holds.at(-1);

    if (previous !== undefined) {
      await previous.release();
    }

    const next = await holdFileLock({ lockPath, checkout: root, terminal: 't42' });

    if (next.kind !== 'held') {
      throw new Error('The test could not replace the claim holder.');
    }

    holds.push(next);
  };

  onTestFinished(async () => {
    for (const hold of holds) {
      await hold.release();
    }
  });

  await replaceHolder();

  const exec: Exec = async () => {
    firstRead.resolve(undefined);
    await replaceHolder();

    return succeeded(terminalReply(outside));
  };

  const { context, notices, shutdown } = startContext(root);

  claimManagerOnStart({ type: 'session_start', reason: 'startup' }, context, exec).catch(
    () => undefined,
  );

  await awaitFirstRead(firstRead.promise);
  await waitForShutdown(shutdown);

  expect(notices).toHaveLength(1);

  expect(notices[0]?.message).toContain(
    `The manager claim of ${root} changed holders 3 times in a row.`,
  );
});

it('classifies a live holder terminal in the same checkout', async ({ onTestFinished }) => {
  const { root } = await seedClaim(onTestFinished, { terminal: 't42' });
  const { exec, calls } = recordingExec(() => succeeded(terminalWith(['pi'], root)));
  const { context, notices, shutdown } = startContext(root);

  claimManagerOnStart({ type: 'session_start', reason: 'startup' }, context, exec).catch(
    () => undefined,
  );

  await waitForShutdown(shutdown);

  expect(notices).toHaveLength(1);
  expect(notices[0]?.type).toBe('error');
  expect(notices[0]?.message).toContain(`Checkout ${await realpath(root)} already has a manager:`);
  expect(notices[0]?.message).toContain('This Pi exits.');
  expect(claimState().held).toBeUndefined();
  expect(calls).toHaveLength(1);
  expect(calls[0]?.commandArguments.slice(0, 2)).toEqual(['get', '--json']);
  expect(calls[0]?.timeout).toBe(5000);
});

const takeOverHolderTerminalCases: {
  name: string;
  reply: (paths: { root: string; otherRepository: string; outside: string }) => ExecResult;
  expectedReads: number;
}[] = [
  {
    name: 'a terminal hc cannot find',
    reply: () => ({
      code: 1,
      killed: false,
      truncated: false,
      stdout: '',
      stderr: JSON.stringify({ error: { kind: 'not_found', message: 'no such terminal' } }),
    }),
    expectedReads: 1,
  },
  {
    name: 'a terminal with no foreground process',
    reply: () => succeeded(terminalWithoutForeground()),
    expectedReads: 4,
  },
  {
    name: 'a terminal with a null foreground process',
    reply: () => succeeded(terminalWithNullForeground()),
    expectedReads: 4,
  },
  {
    name: 'a foreground that runs no Pi',
    reply: ({ root }) => succeeded(terminalReply(root)),
    expectedReads: 4,
  },
  {
    name: 'a Pi foreground in another checkout',
    reply: ({ otherRepository }) => succeeded(terminalWith(['pi'], otherRepository)),
    expectedReads: 4,
  },
  {
    name: 'a Pi foreground outside a repository',
    reply: ({ outside }) => succeeded(terminalWith(['pi'], outside)),
    expectedReads: 4,
  },
];

it.for(takeOverHolderTerminalCases)(
  'classifies a take-over holder terminal: $name',
  async (holderCase, { onTestFinished }) => {
    const { root } = await seedClaim(onTestFinished, { terminal: 't42' });
    const otherRepository = await createTemporaryRepository(onTestFinished);
    const outside = temporaryDirectory(onTestFinished, 'tau-manager-claim-outside-');

    const firstRead = Promise.withResolvers<undefined>();

    const { exec, calls } = recordingExec(() => {
      firstRead.resolve(undefined);

      return holderCase.reply({ root, otherRepository, outside });
    });

    expect(await startClaim(root, exec, firstRead.promise)).toBe(true);
    expect(claimState().held?.root).toBe(await realpath(root));
    expect(calls).toHaveLength(holderCase.expectedReads);
    expect(calls[0]?.commandArguments.slice(0, 2)).toEqual(['get', '--json']);
    expect(calls[0]?.timeout).toBe(5000);
  },
);

it('refuses a holder in another hc session without reading its terminal', async ({
  onTestFinished,
}) => {
  const { root } = await seedClaim(onTestFinished, {
    terminal: 't42',
    hcSession: 'other-session',
  });

  vi.stubEnv('HC_SESSION', 'tau-test-session');

  onTestFinished(() => {
    vi.unstubAllEnvs();
  });

  const { exec, calls } = recordingExec(() => {
    throw new Error('a holder in another hc session must not read its terminal');
  });

  const { context, notices, shutdown } = startContext(root);

  claimManagerOnStart({ type: 'session_start', reason: 'startup' }, context, exec).catch(
    () => undefined,
  );

  await waitForShutdown(shutdown);

  expect(calls).toEqual([]);
  expect(notices).toHaveLength(1);
  expect(notices[0]?.type).toBe('error');
  expect(notices[0]?.message).toContain(`Checkout ${await realpath(root)} already has a manager:`);
  expect(notices[0]?.message).toContain('terminal t42');
  expect(notices[0]?.message).toContain('This Pi exits.');
  expect(claimState().held).toBeUndefined();
});

it('refuses when the holder starts Pi during the rereads', async ({ onTestFinished }) => {
  const { root } = await seedClaim(onTestFinished, { terminal: 't42' });
  const replies = [terminalWithoutForeground(), terminalWith(['pi'], root)];
  const firstRead = Promise.withResolvers<undefined>();

  const { exec, calls } = recordingExec(() => {
    firstRead.resolve(undefined);

    return succeeded(replies.shift() ?? terminalWith(['pi'], root));
  });

  const { context, notices, shutdown } = startContext(root);

  claimManagerOnStart({ type: 'session_start', reason: 'startup' }, context, exec).catch(
    () => undefined,
  );

  await awaitFirstRead(firstRead.promise);
  await waitForShutdown(shutdown);

  expect(calls).toHaveLength(2);
  expect(notices).toHaveLength(1);
  expect(notices[0]?.type).toBe('error');
  expect(notices[0]?.message).toContain(`Checkout ${await realpath(root)} already has a manager:`);
  expect(notices[0]?.message).toContain('This Pi exits.');
  expect(claimState().held).toBeUndefined();
});

it('refuses when fg resumes the holder between the reads', async ({ onTestFinished }) => {
  const { root } = await seedClaim(onTestFinished, { terminal: 't42' });

  const replies = [
    terminalWithoutForeground(),
    terminalWithoutForeground(),
    terminalWith(['pi'], root),
  ];

  const firstRead = Promise.withResolvers<undefined>();

  const { exec, calls } = recordingExec(() => {
    firstRead.resolve(undefined);

    return succeeded(replies.shift() ?? terminalWith(['pi'], root));
  });

  const { context, notices, shutdown } = startContext(root);

  claimManagerOnStart({ type: 'session_start', reason: 'startup' }, context, exec).catch(
    () => undefined,
  );

  await awaitFirstRead(firstRead.promise);
  await waitForShutdown(shutdown);

  expect(calls).toHaveLength(3);
  expect(notices).toHaveLength(1);
  expect(notices[0]?.type).toBe('error');
  expect(notices[0]?.message).toContain(`Checkout ${await realpath(root)} already has a manager:`);
  expect(notices[0]?.message).toContain('This Pi exits.');
  expect(claimState().held).toBeUndefined();
});

it('refuses a holder whose record has an empty token', async ({ onTestFinished }) => {
  const { root } = await seedClaim(onTestFinished, { terminal: 't42', token: '' });
  const firstRead = Promise.withResolvers<undefined>();

  const { exec, calls } = recordingExec(() => {
    firstRead.resolve(undefined);

    return succeeded(terminalReply(root));
  });

  const { context, notices, shutdown } = startContext(root);

  claimManagerOnStart({ type: 'session_start', reason: 'startup' }, context, exec).catch(
    () => undefined,
  );

  await awaitFirstRead(firstRead.promise);
  await waitForShutdown(shutdown);

  expect(notices).toHaveLength(1);
  expect(notices[0]?.type).toBe('error');
  expect(notices[0]?.message).toContain(`Checkout ${await realpath(root)} already has a manager:`);
  expect(notices[0]?.message).toContain(`pid ${String(process.pid)}`);
  expect(notices[0]?.message).toContain('This Pi exits.');
  expect(notices[0]?.message).not.toContain('changed holders');
  expect(calls).toHaveLength(4);
  expect(claimState().held).toBeUndefined();
});

it("passes the refused holder's token when it adopts the claim", async ({ onTestFinished }) => {
  const { root, lockPath } = await seedClaim(onTestFinished, {
    terminal: 't42',
    token: 'first-token',
  });

  const firstRead = Promise.withResolvers<undefined>();

  const { exec, calls } = recordingExec(() => {
    firstRead.resolve(undefined);

    return succeeded(terminalReply(root));
  });

  expect(await startClaim(root, exec, firstRead.promise)).toBe(true);
  expect(calls).toHaveLength(4);
  expect(calls[0]?.timeout).toBe(5000);
  expect(claimState().held?.root).toBe(await realpath(root));
  expect((await readLiveLockHolder(lockPath))?.token).not.toBe('first-token');
});

it('stops at the attempt limit even when the next adoption would hold', async ({
  onTestFinished,
}) => {
  const { root, lockPath } = await claimWorkspace(onTestFinished);
  const holds: HeldLock[] = [];

  const replaceHolder = async (keepToken: boolean): Promise<void> => {
    const current = await readLiveLockHolder(lockPath);
    const previous = holds.at(-1);

    if (previous !== undefined) {
      await previous.release();
    }

    const token = keepToken ? current?.token : 'second-token';

    const next = await holdFileLock({
      lockPath,
      checkout: root,
      terminal: 't42',
      ...(token === undefined ? {} : { token }),
    });

    if (next.kind !== 'held') {
      throw new Error('The test could not replace the claim holder.');
    }

    holds.push(next);
  };

  const first = await holdFileLock({
    lockPath,
    checkout: root,
    terminal: 't42',
    token: 'first-token',
  });

  if (first.kind !== 'held') {
    throw new Error('The test could not hold the claim whose token it wants to replace.');
  }

  holds.push(first);

  onTestFinished(async () => {
    for (const hold of holds) {
      await hold.release();
    }
  });

  let reads = 0;
  const firstRead = Promise.withResolvers<undefined>();

  const { exec, calls } = recordingExec(async () => {
    reads += 1;
    firstRead.resolve(undefined);
    await replaceHolder(reads === 2);

    return succeeded(terminalReply(root));
  });

  const { context, notices, shutdown } = startContext(root);

  claimManagerOnStart({ type: 'session_start', reason: 'startup' }, context, exec).catch(
    () => undefined,
  );

  await awaitFirstRead(firstRead.promise);
  await waitForShutdown(shutdown);

  expect(calls).toHaveLength(8);
  expect(notices).toHaveLength(1);
  expect(notices[0]?.type).toBe('error');

  expect(notices[0]?.message).toContain(
    `The manager claim of ${await realpath(root)} changed holders 3 times in a row.`,
  );

  expect(claimState().held).toBeUndefined();
});

it('warns when it already holds another checkout claim', async ({ onTestFinished }) => {
  vi.stubEnv('TAU_ROLE', 'lead');

  const heldRoot = await realpath(await createTemporaryRepository(onTestFinished));
  const root = await realpath(await createTemporaryRepository(onTestFinished));
  const held = { root: heldRoot, release: async () => undefined };

  claimState().held = held;

  onTestFinished(() => {
    vi.unstubAllEnvs();
    claimState().held = undefined;
  });

  const { exec, calls } = recordingExec(() => {
    throw new Error('a session that already holds another claim must not read hc');
  });

  const { context, notices, shutdown } = startContext(root);

  await claimManagerOnStart({ type: 'session_start', reason: 'startup' }, context, exec);

  expect(shutdown).not.toHaveBeenCalled();

  expect(notices).toEqual([
    {
      message: `This Pi manages ${heldRoot}, so it holds no manager claim for ${root}.`,
      type: 'warning',
    },
  ]);

  expect(calls).toEqual([]);
  expect(claimState().held).toBe(held);
  expect(await readLiveLockHolder(claimPath(root))).toBeUndefined();
});
