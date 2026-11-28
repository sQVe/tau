import { fauxProvider } from '@earendil-works/pi-ai';
import type { AgentSession } from '@earendil-works/pi-coding-agent';
import { getAgentDir } from '@earendil-works/pi-coding-agent';
import type { TestContext } from 'vitest';
import { expect, it, vi } from 'vitest';

import { createBoundSession, shutdownSession } from './piSession.js';
import { temporaryDirectory } from './temporaryDirectoryHarness.js';

interface CollectedCleanups {
  registerCleanup: TestContext['onTestFinished'];
  runCleanups: (context: TestContext) => Promise<void>;
}

const collectCleanups = (): CollectedCleanups => {
  const cleanups: Parameters<TestContext['onTestFinished']>[0][] = [];

  return {
    registerCleanup: (cleanup) => {
      cleanups.push(cleanup);
    },
    runCleanups: async (context) => {
      for (const cleanup of cleanups.toReversed()) {
        await cleanup(context);
      }
    },
  };
};

const createSessionThatRecordsAgentDirectories = async (
  registerCleanup: TestContext['onTestFinished'],
  options: { cwd: string; agentDirectory: string; readAgentDirectories: string[] },
): Promise<void> => {
  const provider = fauxProvider({ provider: 'tau-pi-session-test' });

  await createBoundSession(registerCleanup, {
    cwd: options.cwd,
    agentDirectory: options.agentDirectory,
    providers: [provider],
    extensionFactories: [
      (pi) => {
        options.readAgentDirectories.push(getAgentDir());

        pi.on('session_start', () => {
          options.readAgentDirectories.push(getAgentDir());
        });

        pi.on('session_shutdown', () => {
          options.readAgentDirectories.push(getAgentDir());
        });
      },
    ],
  });
};

it('runs the session against the agent directory, then restores the earlier value', async (context) => {
  const { onTestFinished } = context;
  const previousAgentDirectory = temporaryDirectory(onTestFinished, 'tau-pi-session-previous-');
  const directory = temporaryDirectory(onTestFinished, 'tau-pi-session-');
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-pi-session-agent-');

  vi.stubEnv('PI_CODING_AGENT_DIR', previousAgentDirectory);

  onTestFinished(() => {
    vi.unstubAllEnvs();
  });

  const readAgentDirectories: string[] = [];
  const { registerCleanup, runCleanups } = collectCleanups();

  await createSessionThatRecordsAgentDirectories(registerCleanup, {
    cwd: directory,
    agentDirectory,
    readAgentDirectories,
  });

  expect(readAgentDirectories).toEqual([agentDirectory, agentDirectory]);

  await runCleanups(context);

  expect(readAgentDirectories).toEqual([agentDirectory, agentDirectory, agentDirectory]);
  expect(process.env.PI_CODING_AGENT_DIR).toBe(previousAgentDirectory);
});

it('leaves the agent directory unset when it was unset, and keeps the caller stubs', async (context) => {
  const { onTestFinished } = context;
  vi.stubEnv('PI_CODING_AGENT_DIR', undefined);
  vi.stubEnv('TAU_ROLE', 'worker');

  onTestFinished(() => {
    vi.unstubAllEnvs();
  });

  const directory = temporaryDirectory(onTestFinished, 'tau-pi-session-');
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-pi-session-agent-');

  const readAgentDirectories: string[] = [];
  const { registerCleanup, runCleanups } = collectCleanups();

  await createSessionThatRecordsAgentDirectories(registerCleanup, {
    cwd: directory,
    agentDirectory,
    readAgentDirectories,
  });

  await runCleanups(context);

  expect(readAgentDirectories).toEqual([agentDirectory, agentDirectory, agentDirectory]);
  expect(process.env.PI_CODING_AGENT_DIR).toBeUndefined();
  expect(process.env.TAU_ROLE).toBe('worker');
});

it('emits session_shutdown before disposing the session', async () => {
  const order: string[] = [];

  const session = {
    extensionRunner: {
      emit: (event: unknown) => {
        order.push(`emit:${(event as { reason: string }).reason}`);

        return Promise.resolve({});
      },
    },
    dispose: () => {
      order.push('dispose');
    },
  } as unknown as AgentSession;

  await shutdownSession(session);

  expect(order).toEqual(['emit:quit', 'dispose']);
});
