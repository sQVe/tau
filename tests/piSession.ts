import { InMemoryCredentialStore, InMemoryModelsStore } from '@earendil-works/pi-ai';
import type { FauxProviderHandle } from '@earendil-works/pi-ai';
import {
  DefaultResourceLoader,
  ModelRuntime,
  SessionManager,
  SettingsManager,
  createAgentSession,
} from '@earendil-works/pi-coding-agent';
import type {
  AgentSession,
  LoadExtensionsResult,
  SessionStartEvent,
} from '@earendil-works/pi-coding-agent';
import type { TestContext } from 'vitest';

type LoaderOptions = ConstructorParameters<typeof DefaultResourceLoader>[0];

interface PiSession {
  session: AgentSession;
  extensionsResult: LoadExtensionsResult;
}

interface PiSessionOptions {
  cwd: string;
  agentDirectory: string;
  /** The first provider supplies the session model. */
  providers: [FauxProviderHandle, ...FauxProviderHandle[]];
  tools?: string[];
  extensionPaths?: string[];
  skillPaths?: string[];
  extensionFactories?: NonNullable<LoaderOptions['extensionFactories']>;
  settings?: Parameters<typeof SettingsManager.inMemory>[0];
  sessionManager?: SessionManager;
  sessionStartEvent?: SessionStartEvent;
  trusted?: boolean;
}

interface AgentDirectoryOwnership {
  agentDirectory: string;
  previous: string | undefined;
}

// A session appears here only when createPiSession set PI_CODING_AGENT_DIR for it. shutdownSession
// restores the variable for such a session and touches no process state for any other session.
const agentDirectoryOwners = new WeakMap<AgentSession, AgentDirectoryOwnership>();

const writeAgentDirectory = (value: string | undefined): void => {
  if (value === undefined) {
    delete process.env.PI_CODING_AGENT_DIR;
  } else {
    process.env.PI_CODING_AGENT_DIR = value;
  }
};

const describeAgentDirectory = (value: string | undefined): string =>
  value === undefined ? 'unset' : `"${value}"`;

const emitShutdown = async (session: AgentSession): Promise<void> => {
  await session.extensionRunner.emit({ type: 'session_shutdown', reason: 'quit' });
  session.dispose();
};

const takeOwnership = (session: AgentSession): AgentDirectoryOwnership | undefined => {
  const ownership = agentDirectoryOwners.get(session);

  if (ownership !== undefined) {
    agentDirectoryOwners.delete(session);
  }

  return ownership;
};

// A raw AgentSession.dispose() invalidates the runner without a shutdown event. Pi's runtime emits
// session_shutdown first, so extensions can stop their timers and subscriptions.
export const shutdownSession = async (session: AgentSession): Promise<void> => {
  const ownership = takeOwnership(session);

  if (ownership === undefined) {
    await emitShutdown(session);

    return;
  }

  const found = process.env.PI_CODING_AGENT_DIR;
  const changed = found !== ownership.agentDirectory;

  if (changed) {
    process.env.PI_CODING_AGENT_DIR = ownership.agentDirectory;
  }

  try {
    await emitShutdown(session);
  } finally {
    writeAgentDirectory(ownership.previous);
  }

  if (changed) {
    throw new Error(
      `PI_CODING_AGENT_DIR was ${describeAgentDirectory(found)} at session shutdown, expected ${describeAgentDirectory(ownership.agentDirectory)}.`,
    );
  }
};

const buildSession = async (options: PiSessionOptions): Promise<PiSession> => {
  const { cwd, agentDirectory, providers } = options;

  const settingsManager = SettingsManager.inMemory(
    options.settings ?? { compaction: { enabled: false } },
  );

  if (options.trusted === true) {
    settingsManager.setProjectTrusted(true);
  }

  const loader = new DefaultResourceLoader({
    cwd,
    agentDir: agentDirectory,
    settingsManager,
    additionalExtensionPaths: options.extensionPaths ?? [],
    additionalSkillPaths: options.skillPaths ?? [],
    extensionFactories: options.extensionFactories ?? [],
    noExtensions: true,
    noSkills: true,
    noPromptTemplates: true,
    noThemes: true,
  });

  await loader.reload();

  const modelRuntime = await ModelRuntime.create({
    credentials: new InMemoryCredentialStore(),
    modelsStore: new InMemoryModelsStore(),
    modelsPath: null,
    refreshOnCreate: false,
  });

  for (const provider of providers) {
    modelRuntime.registerNativeProvider(provider.provider);
  }

  const { session, extensionsResult } = await createAgentSession({
    cwd,
    agentDir: agentDirectory,
    modelRuntime,
    model: providers[0].getModel(),
    resourceLoader: loader,
    sessionManager: options.sessionManager ?? SessionManager.inMemory(cwd),
    settingsManager,
    ...(options.tools === undefined ? {} : { tools: options.tools }),
    ...(options.sessionStartEvent === undefined
      ? {}
      : { sessionStartEvent: options.sessionStartEvent }),
  });

  return { session, extensionsResult };
};

// A real Pi session on faux providers that loads only the named extensions and skills. The caller
// binds extensions, because the UI context differs per test.
export const createPiSession = async (
  registerCleanup: TestContext['onTestFinished'],
  options: PiSessionOptions,
): Promise<PiSession> => {
  const previousAgentDirectory = process.env.PI_CODING_AGENT_DIR;

  // Pi's getAgentDir() reads this variable, so extensions see the same directory the loader and
  // session use instead of the developer's own agent directory.
  process.env.PI_CODING_AGENT_DIR = options.agentDirectory;

  let created: PiSession;

  try {
    created = await buildSession(options);
  } catch (error) {
    writeAgentDirectory(previousAgentDirectory);

    throw error;
  }

  agentDirectoryOwners.set(created.session, {
    agentDirectory: options.agentDirectory,
    previous: previousAgentDirectory,
  });

  registerCleanup(async () => {
    await shutdownSession(created.session);
  });

  return created;
};

type BindOptions = Parameters<
  Awaited<ReturnType<typeof createPiSession>>['session']['bindExtensions']
>[0];

export const createBoundSession = async (
  registerCleanup: TestContext['onTestFinished'],
  options: PiSessionOptions,
  bindOptions: BindOptions = {},
): Promise<PiSession> => {
  const created = await createPiSession(registerCleanup, options);

  if (created.extensionsResult.errors.length > 0) {
    throw new Error(
      `Extensions failed to load: ${JSON.stringify(created.extensionsResult.errors)}`,
    );
  }

  await created.session.bindExtensions(bindOptions);

  return created;
};
