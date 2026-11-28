import { fauxProvider } from '@earendil-works/pi-ai';
import type { FauxProviderHandle } from '@earendil-works/pi-ai';
import { getAgentDir } from '@earendil-works/pi-coding-agent';
import type { AgentSession } from '@earendil-works/pi-coding-agent';
import type { TestContext } from 'vitest';
import { expect, it, vi } from 'vitest';

import { createBoundSession, shutdownSession } from './piSession.js';
import { temporaryDirectory } from './temporaryDirectoryHarness.js';

interface CollectedCleanups {
  registerCleanup: TestContext['onTestFinished'];
  add: (cleanup: () => Promise<void> | void) => void;
  run: (context: TestContext) => Promise<void>;
}

const collectCleanups = (): CollectedCleanups => {
  const cleanups: Parameters<TestContext['onTestFinished']>[0][] = [];

  return {
    registerCleanup: (cleanup) => {
      cleanups.push(cleanup);
    },
    add: (cleanup) => {
      cleanups.push(() => cleanup());
    },
    run: async (context) => {
      for (const cleanup of cleanups.toReversed()) {
        await cleanup(context);
      }
    },
  };
};

const setAgentDirectory = (value: string | undefined): void => {
  if (value === undefined) {
    delete process.env.PI_CODING_AGENT_DIR;
  } else {
    process.env.PI_CODING_AGENT_DIR = value;
  }
};

const useAgentDirectoryBaseline = (
  onTestFinished: TestContext['onTestFinished'],
  value: string | undefined,
): void => {
  const original = process.env.PI_CODING_AGENT_DIR;

  setAgentDirectory(value);

  onTestFinished(() => {
    setAgentDirectory(original);
  });
};

const createRecordingSession = async (
  registerCleanup: TestContext['onTestFinished'],
  options: { cwd: string; agentDirectory: string },
): Promise<{ session: AgentSession; readAgentDirectories: string[] }> => {
  const provider = fauxProvider({ provider: 'tau-pi-session-test' });
  const readAgentDirectories: string[] = [];

  const { session } = await createBoundSession(registerCleanup, {
    cwd: options.cwd,
    agentDirectory: options.agentDirectory,
    providers: [provider],
    extensionFactories: [
      (pi) => {
        readAgentDirectories.push(getAgentDir());

        pi.on('session_start', () => {
          readAgentDirectories.push(getAgentDir());
        });

        pi.on('session_shutdown', () => {
          readAgentDirectories.push(getAgentDir());
        });
      },
    ],
  });

  return { session, readAgentDirectories };
};

it('restores the earlier value after a direct shutdown', async (context) => {
  const { onTestFinished } = context;
  const baseline = temporaryDirectory(onTestFinished, 'tau-pi-session-baseline-');
  const directory = temporaryDirectory(onTestFinished, 'tau-pi-session-');
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-pi-session-agent-');

  useAgentDirectoryBaseline(onTestFinished, baseline);

  const { session, readAgentDirectories } = await createRecordingSession(() => undefined, {
    cwd: directory,
    agentDirectory,
  });

  await shutdownSession(session);

  expect(readAgentDirectories).toEqual([agentDirectory, agentDirectory, agentDirectory]);
  expect(process.env.PI_CODING_AGENT_DIR).toBe(baseline);
});

it('restores the earlier value after the registered cleanup', async (context) => {
  const { onTestFinished } = context;
  const baseline = temporaryDirectory(onTestFinished, 'tau-pi-session-baseline-');
  const directory = temporaryDirectory(onTestFinished, 'tau-pi-session-');
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-pi-session-agent-');

  useAgentDirectoryBaseline(onTestFinished, baseline);

  const { registerCleanup, run } = collectCleanups();

  const { readAgentDirectories } = await createRecordingSession(registerCleanup, {
    cwd: directory,
    agentDirectory,
  });

  await run(context);

  expect(readAgentDirectories).toEqual([agentDirectory, agentDirectory, agentDirectory]);
  expect(process.env.PI_CODING_AGENT_DIR).toBe(baseline);
});

it('restores an unset earlier value', async (context) => {
  const { onTestFinished } = context;
  const directory = temporaryDirectory(onTestFinished, 'tau-pi-session-');
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-pi-session-agent-');

  useAgentDirectoryBaseline(onTestFinished, undefined);

  const { registerCleanup, run } = collectCleanups();
  await createRecordingSession(registerCleanup, { cwd: directory, agentDirectory });

  await run(context);

  expect(process.env.PI_CODING_AGENT_DIR).toBeUndefined();
});

it('restores the earlier value when session creation rejects', async (context) => {
  const { onTestFinished } = context;
  const baseline = temporaryDirectory(onTestFinished, 'tau-pi-session-baseline-');
  const directory = temporaryDirectory(onTestFinished, 'tau-pi-session-');
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-pi-session-agent-');

  useAgentDirectoryBaseline(onTestFinished, baseline);

  // createPiSession reads the first provider's model, so an empty list rejects after it sets the
  // variable and before a session exists.
  const providers = [] as unknown as [FauxProviderHandle];

  await expect(
    createBoundSession(onTestFinished, { cwd: directory, agentDirectory, providers }),
  ).rejects.toThrow('getModel');

  expect(process.env.PI_CODING_AGENT_DIR).toBe(baseline);
});

it('finishes shutdown, restores the earlier value, and throws when the variable changed', async (context) => {
  const { onTestFinished } = context;
  const baseline = temporaryDirectory(onTestFinished, 'tau-pi-session-baseline-');
  const directory = temporaryDirectory(onTestFinished, 'tau-pi-session-');
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-pi-session-agent-');
  const other = temporaryDirectory(onTestFinished, 'tau-pi-session-other-');

  useAgentDirectoryBaseline(onTestFinished, baseline);

  const { session, readAgentDirectories } = await createRecordingSession(() => undefined, {
    cwd: directory,
    agentDirectory,
  });

  setAgentDirectory(other);

  await expect(shutdownSession(session)).rejects.toThrow(
    `PI_CODING_AGENT_DIR was "${other}" at session shutdown, expected "${agentDirectory}".`,
  );

  expect(readAgentDirectories).toEqual([agentDirectory, agentDirectory, agentDirectory]);
  expect(process.env.PI_CODING_AGENT_DIR).toBe(baseline);
});

it('restores the earlier value when a caller cleanup runs first', async (context) => {
  const { onTestFinished } = context;
  const baseline = temporaryDirectory(onTestFinished, 'tau-pi-session-baseline-');
  const directory = temporaryDirectory(onTestFinished, 'tau-pi-session-');
  const agentDirectory = temporaryDirectory(onTestFinished, 'tau-pi-session-agent-');

  useAgentDirectoryBaseline(onTestFinished, baseline);
  const previousRole = process.env.TAU_ROLE;
  vi.stubEnv('TAU_ROLE', 'worker');

  const { registerCleanup, add, run } = collectCleanups();
  await createRecordingSession(registerCleanup, { cwd: directory, agentDirectory });

  add(() => {
    vi.unstubAllEnvs();
  });

  await run(context);

  expect(process.env.PI_CODING_AGENT_DIR).toBe(baseline);
  expect(process.env.TAU_ROLE).toBe(previousRole);
});
