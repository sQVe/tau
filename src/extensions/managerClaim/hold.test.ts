import { realpath } from 'node:fs/promises';
import { join } from 'node:path';

import type { ExtensionContext } from '@earendil-works/pi-coding-agent';
import { expect, it, vi } from 'vitest';

import { createTemporaryRepository } from '../../../tests/gitRepository.js';
import { temporaryDirectory } from '../../../tests/temporaryDirectoryHarness.js';
import type { Exec } from '../../command.js';
import { holdFileLock, readLiveLockHolder } from '../../fileLock/fileLock.js';
import { claimManagerOnStart, releaseManagerClaim } from './hold.js';

interface HeldManagerClaim {
  root: string;
  release: () => Promise<void>;
}

interface ManagerClaimState {
  held: HeldManagerClaim | undefined;
}

interface RecordedHcCall {
  commandArguments: string[];
  timeout: number | undefined;
}

type ExecResult = Awaited<ReturnType<Exec>>;

const stateKey = Symbol.for('tau.managerClaim.held');
const sharedState = globalThis as { [stateKey]?: ManagerClaimState };

const claimState = (): ManagerClaimState => {
  const found = sharedState[stateKey];

  if (found === undefined) {
    throw new Error('The manager claim state is missing.');
  }

  return found;
};

const claimPath = (root: string): string => join(root, '.tau', 'manager', 'claim');

const startContext = (cwd: string, mode = 'tui') => {
  const notices: { message: string; type: string | undefined }[] = [];
  const shutdown = vi.fn<() => void>();

  const context = {
    cwd,
    mode,
    ui: {
      notify: (message: string, type?: string) => {
        notices.push({ message, type });
      },
    },
    shutdown,
  } as unknown as ExtensionContext;

  return { context, notices, shutdown };
};

const succeeded = (stdout: string): ExecResult => ({
  code: 0,
  killed: false,
  truncated: false,
  stdout,
  stderr: '',
});

const terminalReply = (cwd: string): string =>
  JSON.stringify({
    address: 't42',
    state: 'live',
    foreground: { pid: 123, name: 'sleep', argv: ['sleep', '60'], cwd },
  });

const terminalWith = (argv: string[], cwd: string): string =>
  JSON.stringify({
    address: 't42',
    state: 'live',
    foreground: { pid: 123, name: argv[0] ?? 'unknown', argv, cwd },
  });

const terminalWithoutForeground = (): string => JSON.stringify({ address: 't42', state: 'live' });

const terminalWithNullForeground = (): string =>
  JSON.stringify({ address: 't42', state: 'live', foreground: null });

const missingTerminal: ExecResult = {
  code: 1,
  killed: false,
  truncated: false,
  stdout: '',
  stderr: JSON.stringify({ error: { kind: 'not_found', message: 'no such terminal' } }),
};

const recordingExec = (
  handler: () => ExecResult | Promise<ExecResult>,
): { exec: Exec; calls: RecordedHcCall[] } => {
  const calls: RecordedHcCall[] = [];

  const exec: Exec = async (_command, commandArguments, options) => {
    calls.push({ commandArguments: [...commandArguments], timeout: options?.timeout });

    return handler();
  };

  return { exec, calls };
};

const failedExec: Exec = async () => ({
  code: 1,
  killed: false,
  truncated: false,
  stdout: '',
  stderr: 'hc get t42 failed: socket closed',
});

it('takes a plain hold when the adopted claim is released first', async ({ onTestFinished }) => {
  vi.stubEnv('TAU_ROLE', 'lead');

  const root = await createTemporaryRepository(onTestFinished);
  const outside = temporaryDirectory(onTestFinished, 'tau-manager-claim-outside-');
  const lockPath = claimPath(root);
  const held = await holdFileLock({ lockPath, checkout: root, terminal: 't42' });

  if (held.kind !== 'held') {
    throw new Error('The test could not hold the claim it wants the start to adopt.');
  }

  onTestFinished(async () => {
    vi.unstubAllEnvs();
    await releaseManagerClaim('quit');
    await held.release();
  });

  const exec: Exec = async () => {
    await held.release();

    return succeeded(terminalReply(outside));
  };

  const { context, notices, shutdown } = startContext(root);

  await claimManagerOnStart({ type: 'session_start', reason: 'startup' }, context, exec);

  expect(shutdown).not.toHaveBeenCalled();
  expect(notices).toEqual([]);
  expect(claimState().held?.root).toBe(root);
  expect(await readLiveLockHolder(lockPath)).toMatchObject({ pid: process.pid });
});

it('fails when the claim changes holders on every attempt', async ({ onTestFinished }) => {
  vi.stubEnv('TAU_ROLE', 'lead');

  const root = await createTemporaryRepository(onTestFinished);
  const outside = temporaryDirectory(onTestFinished, 'tau-manager-claim-outside-');
  const lockPath = claimPath(root);
  const holds: Awaited<ReturnType<typeof holdFileLock>>[] = [];

  const replaceHolder = async (): Promise<void> => {
    const previous = holds.at(-1);

    if (previous?.kind === 'held') {
      await previous.release();
    }

    holds.push(await holdFileLock({ lockPath, checkout: root, terminal: 't42' }));
  };

  await replaceHolder();

  onTestFinished(async () => {
    vi.unstubAllEnvs();
    await releaseManagerClaim('quit');

    for (const hold of holds) {
      if (hold.kind === 'held') {
        await hold.release();
      }
    }
  });

  const exec: Exec = async () => {
    await replaceHolder();

    return succeeded(terminalReply(outside));
  };

  const { context, notices, shutdown } = startContext(root);

  claimManagerOnStart({ type: 'session_start', reason: 'startup' }, context, exec).catch(
    () => undefined,
  );

  await vi.waitFor(() => {
    expect(shutdown).toHaveBeenCalledOnce();
  });

  expect(notices).toHaveLength(1);

  expect(notices[0]?.message).toContain(
    `The manager claim of ${root} changed holders 3 times in a row.`,
  );
});

it('exits when the holder terminal cannot be read', async ({ onTestFinished }) => {
  vi.stubEnv('TAU_ROLE', 'lead');

  const root = await createTemporaryRepository(onTestFinished);
  const lockPath = claimPath(root);
  const held = await holdFileLock({ lockPath, checkout: root, terminal: 't42' });

  if (held.kind !== 'held') {
    throw new Error('The test could not hold the claim whose terminal it wants to fail to read.');
  }

  onTestFinished(async () => {
    vi.unstubAllEnvs();
    await releaseManagerClaim('quit');
    await held.release();
  });

  const exec: Exec = failedExec;

  const { context, notices, shutdown } = startContext(root);

  claimManagerOnStart({ type: 'session_start', reason: 'startup' }, context, exec).catch(
    () => undefined,
  );

  await vi.waitFor(() => {
    expect(shutdown).toHaveBeenCalledOnce();
  });

  expect(notices).toHaveLength(1);
  expect(notices[0]?.type).toBe('error');
  expect(notices[0]?.message).toContain(`Manager claim failed for ${root}:`);
  expect(notices[0]?.message).toContain('socket closed');
  expect(notices[0]?.message).toContain('This Pi exits.');
});

const liveHolderTerminalCases: {
  name: string;
  terminal: string | undefined;
  reply: (paths: { root: string; otherRepository: string; outside: string }) => ExecResult;
  expectedCalls: number;
  expectedCommand: string[] | undefined;
  expectedTimeout: number | undefined;
}[] = [
  {
    name: 'no terminal address',
    terminal: undefined,
    reply: () => {
      throw new Error('hc must not be read without a terminal address');
    },
    expectedCalls: 0,
    expectedCommand: undefined,
    expectedTimeout: undefined,
  },
  {
    name: 'a Pi foreground in the same checkout',
    terminal: 't42',
    reply: ({ root }) => succeeded(terminalWith(['pi'], root)),
    expectedCalls: 1,
    expectedCommand: ['get', '--json'],
    expectedTimeout: 5000,
  },
];

it.for(liveHolderTerminalCases)(
  'classifies a live holder terminal: $name',
  async (holderCase, { onTestFinished }) => {
    vi.stubEnv('TAU_ROLE', 'lead');

    const root = await createTemporaryRepository(onTestFinished);
    const otherRepository = await createTemporaryRepository(onTestFinished);
    const outside = temporaryDirectory(onTestFinished, 'tau-manager-claim-outside-');
    const lockPath = claimPath(root);

    const held = await holdFileLock({
      lockPath,
      checkout: root,
      terminal: holderCase.terminal,
    });

    if (held.kind !== 'held') {
      throw new Error('The test could not hold the claim whose terminal it wants to classify.');
    }

    onTestFinished(async () => {
      vi.unstubAllEnvs();
      await releaseManagerClaim('quit');
      await held.release();
    });

    const { exec, calls } = recordingExec(() =>
      holderCase.reply({ root, otherRepository, outside }),
    );

    const { context, notices, shutdown } = startContext(root);

    claimManagerOnStart({ type: 'session_start', reason: 'startup' }, context, exec).catch(
      () => undefined,
    );

    await vi.waitFor(() => {
      if (shutdown.mock.calls.length === 0) {
        throw new Error('The session did not exit.');
      }
    });

    expect(shutdown).toHaveBeenCalledOnce();
    expect(notices).toHaveLength(1);
    expect(notices[0]?.type).toBe('error');

    expect(notices[0]?.message).toContain(
      `Checkout ${await realpath(root)} already has a manager:`,
    );

    expect(notices[0]?.message).toContain('This Pi exits.');
    expect(claimState().held).toBeUndefined();
    expect(calls).toHaveLength(holderCase.expectedCalls);
    expect(calls[0]?.commandArguments.slice(0, 2)).toEqual(holderCase.expectedCommand);
    expect(calls[0]?.timeout).toBe(holderCase.expectedTimeout);
  },
);

const takeOverHolderTerminalCases: {
  name: string;
  reply: (paths: { root: string; otherRepository: string; outside: string }) => ExecResult;
}[] = [
  {
    name: 'a terminal hc cannot find',
    reply: () => missingTerminal,
  },
  {
    name: 'a terminal with no foreground process',
    reply: () => succeeded(terminalWithoutForeground()),
  },
  {
    name: 'a terminal with a null foreground process',
    reply: () => succeeded(terminalWithNullForeground()),
  },
  {
    name: 'a foreground that runs no Pi',
    reply: ({ root }) => succeeded(terminalReply(root)),
  },
  {
    name: 'a Pi foreground in another checkout',
    reply: ({ otherRepository }) => succeeded(terminalWith(['pi'], otherRepository)),
  },
  {
    name: 'a Pi foreground outside a repository',
    reply: ({ outside }) => succeeded(terminalWith(['pi'], outside)),
  },
];

it.for(takeOverHolderTerminalCases)(
  'classifies a take-over holder terminal: $name',
  async (holderCase, { onTestFinished }) => {
    vi.stubEnv('TAU_ROLE', 'lead');

    const root = await createTemporaryRepository(onTestFinished);
    const otherRepository = await createTemporaryRepository(onTestFinished);
    const outside = temporaryDirectory(onTestFinished, 'tau-manager-claim-outside-');
    const lockPath = claimPath(root);

    const held = await holdFileLock({ lockPath, checkout: root, terminal: 't42' });

    if (held.kind !== 'held') {
      throw new Error('The test could not hold the claim whose terminal it wants to classify.');
    }

    onTestFinished(async () => {
      vi.unstubAllEnvs();
      await releaseManagerClaim('quit');
      await held.release();
    });

    const { exec, calls } = recordingExec(() =>
      holderCase.reply({ root, otherRepository, outside }),
    );

    const { context, notices, shutdown } = startContext(root);

    await claimManagerOnStart({ type: 'session_start', reason: 'startup' }, context, exec);

    expect(shutdown).not.toHaveBeenCalled();
    expect(notices).toEqual([]);
    expect(claimState().held?.root).toBe(await realpath(root));
    expect(calls).toHaveLength(1);
    expect(calls[0]?.commandArguments.slice(0, 2)).toEqual(['get', '--json']);
    expect(calls[0]?.timeout).toBe(5000);
  },
);

it("passes the refused holder's token when it adopts the claim", async ({ onTestFinished }) => {
  vi.stubEnv('TAU_ROLE', 'lead');

  const root = await createTemporaryRepository(onTestFinished);
  const lockPath = claimPath(root);

  const held = await holdFileLock({
    lockPath,
    checkout: root,
    terminal: 't42',
    token: 'first-token',
  });

  if (held.kind !== 'held') {
    throw new Error('The test could not hold the claim it wants the start to adopt.');
  }

  onTestFinished(async () => {
    vi.unstubAllEnvs();
    await releaseManagerClaim('quit');
    await held.release();
  });

  const { exec, calls } = recordingExec(() => succeeded(terminalReply(root)));
  const { context, notices, shutdown } = startContext(root);

  await claimManagerOnStart({ type: 'session_start', reason: 'startup' }, context, exec);

  expect(shutdown).not.toHaveBeenCalled();
  expect(notices).toEqual([]);
  expect(calls).toHaveLength(1);
  expect(calls[0]?.timeout).toBe(5000);
  expect(claimState().held?.root).toBe(await realpath(root));
  expect((await readLiveLockHolder(lockPath))?.token).not.toBe('first-token');
});

it('stops at the attempt limit even when the next adoption would hold', async ({
  onTestFinished,
}) => {
  vi.stubEnv('TAU_ROLE', 'lead');

  const root = await createTemporaryRepository(onTestFinished);
  const lockPath = claimPath(root);
  const holds: Awaited<ReturnType<typeof holdFileLock>>[] = [];

  const replaceHolder = async (keepToken: boolean): Promise<void> => {
    const current = await readLiveLockHolder(lockPath);
    const previous = holds.at(-1);

    if (previous?.kind === 'held') {
      await previous.release();
    }

    const token = keepToken ? current?.token : 'second-token';

    holds.push(
      await holdFileLock({
        lockPath,
        checkout: root,
        terminal: 't42',
        ...(token === undefined ? {} : { token }),
      }),
    );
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
    vi.unstubAllEnvs();
    await releaseManagerClaim('quit');

    for (const hold of holds) {
      if (hold.kind === 'held') {
        await hold.release();
      }
    }
  });

  let reads = 0;

  const { exec, calls } = recordingExec(async () => {
    reads += 1;
    await replaceHolder(reads === 2);

    return succeeded(terminalReply(root));
  });

  const { context, notices, shutdown } = startContext(root);

  claimManagerOnStart({ type: 'session_start', reason: 'startup' }, context, exec).catch(
    () => undefined,
  );

  await vi.waitFor(() => {
    expect(shutdown).toHaveBeenCalledOnce();
  });

  expect(calls).toHaveLength(2);
  expect(notices).toHaveLength(1);
  expect(notices[0]?.type).toBe('error');

  expect(notices[0]?.message).toContain(
    `The manager claim of ${await realpath(root)} changed holders 3 times in a row.`,
  );

  expect(claimState().held).toBeUndefined();
});

it.for([
  { name: 'startup', reason: 'startup', exits: true },
  { name: 'reload', reason: 'reload', exits: false },
] as const)(
  'refuses a live pid-only holder on $name',
  async ({ reason, exits }, { onTestFinished }) => {
    vi.stubEnv('TAU_ROLE', 'lead');

    const root = await createTemporaryRepository(onTestFinished);
    const lockPath = claimPath(root);
    const held = await holdFileLock({ lockPath, checkout: root, terminal: undefined });

    if (held.kind !== 'held') {
      throw new Error('The test could not hold the claim it wants the start to refuse.');
    }

    onTestFinished(async () => {
      vi.unstubAllEnvs();
      await releaseManagerClaim('quit');
      await held.release();
    });

    const { exec, calls } = recordingExec(() => {
      throw new Error('hc must not be read for a holder without a terminal address');
    });

    const { context, notices, shutdown } = startContext(root);
    const running = claimManagerOnStart({ type: 'session_start', reason }, context, exec);

    if (exits) {
      running.catch(() => undefined);

      await vi.waitFor(() => {
        if (shutdown.mock.calls.length === 0) {
          throw new Error('The session did not exit.');
        }
      });
    } else {
      await running;
    }

    const expectedShutdownCalls = exits ? 1 : 0;
    const expectedNoticeType = exits ? 'error' : 'warning';

    const expectedSuffix = exits ? 'This Pi exits.' : 'This session holds no manager claim.';

    expect(shutdown).toHaveBeenCalledTimes(expectedShutdownCalls);
    expect(calls).toEqual([]);
    expect(notices).toHaveLength(1);
    expect(notices[0]?.type).toBe(expectedNoticeType);

    expect(notices[0]?.message).toContain(
      `Checkout ${await realpath(root)} already has a manager:`,
    );

    expect(notices[0]?.message).toContain(expectedSuffix);
    expect(claimState().held).toBeUndefined();
  },
);

it.for([
  { name: 'startup', reason: 'startup', exits: true },
  { name: 'reload', reason: 'reload', exits: false },
] as const)('reports a claim failure on $name', async ({ reason, exits }, { onTestFinished }) => {
  vi.stubEnv('TAU_ROLE', 'lead');

  const root = await createTemporaryRepository(onTestFinished);
  const lockPath = claimPath(root);
  const held = await holdFileLock({ lockPath, checkout: root, terminal: 't42' });

  if (held.kind !== 'held') {
    throw new Error('The test could not hold the claim whose terminal it wants to fail to read.');
  }

  onTestFinished(async () => {
    vi.unstubAllEnvs();
    await releaseManagerClaim('quit');
    await held.release();
  });

  const { context, notices, shutdown } = startContext(root);
  const running = claimManagerOnStart({ type: 'session_start', reason }, context, failedExec);

  if (exits) {
    running.catch(() => undefined);

    await vi.waitFor(() => {
      if (shutdown.mock.calls.length === 0) {
        throw new Error('The session did not exit.');
      }
    });
  } else {
    await running;
  }

  const expectedShutdownCalls = exits ? 1 : 0;
  const expectedNoticeType = exits ? 'error' : 'warning';
  const expectedSuffix = exits ? 'This Pi exits.' : 'This session holds no manager claim.';

  expect(shutdown).toHaveBeenCalledTimes(expectedShutdownCalls);
  expect(notices).toHaveLength(1);
  expect(notices[0]?.type).toBe(expectedNoticeType);
  expect(notices[0]?.message).toContain(`Manager claim failed for ${await realpath(root)}:`);
  expect(notices[0]?.message).toContain('socket closed');
  expect(notices[0]?.message).toContain(expectedSuffix);
  expect(claimState().held).toBeUndefined();
});

it.for([
  { name: 'a worker', role: 'worker', mode: 'tui' },
  { name: 'an architect', role: 'architect', mode: 'tui' },
  { name: 'an rpc session', role: 'lead', mode: 'rpc' },
] as const)('takes no claim for $name', async ({ role, mode }, { onTestFinished }) => {
  vi.stubEnv('TAU_ROLE', role);

  const root = await createTemporaryRepository(onTestFinished);
  const lockPath = claimPath(root);

  const held = await holdFileLock({
    lockPath,
    checkout: root,
    terminal: undefined,
    token: 'old',
  });

  if (held.kind !== 'held') {
    throw new Error('The test could not hold the claim an ineligible session must leave alone.');
  }

  onTestFinished(async () => {
    vi.unstubAllEnvs();
    await releaseManagerClaim('quit');
    await held.release();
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

it('warns when it already holds another checkout claim', async ({ onTestFinished }) => {
  vi.stubEnv('TAU_ROLE', 'lead');

  const heldRoot = await realpath(await createTemporaryRepository(onTestFinished));
  const root = await realpath(await createTemporaryRepository(onTestFinished));
  const held = { root: heldRoot, release: async () => undefined };

  claimState().held = held;

  onTestFinished(() => {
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
