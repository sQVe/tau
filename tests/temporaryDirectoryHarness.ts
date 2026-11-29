import { mkdtempSync, rmSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll } from 'vitest';

type Cleanup = () => Promise<void> | void;

export type SuiteCleanup = (cleanup: Cleanup) => void;

interface HarnessState {
  trackedDirectories: Set<string>;
  handlersInstalled: boolean;
}

interface RemovalFailure {
  directory: string;
  error: unknown;
}

// A test file that resets modules loads a fresh copy of this module in the same process. The state
// lives on globalThis so every copy shares one directory set and one set of process handlers.
const stateKey = Symbol.for('tau.temporaryDirectoryHarness');

const sharedState = globalThis as { [stateKey]?: HarnessState };

const state = sharedState[stateKey] ?? {
  trackedDirectories: new Set<string>(),
  handlersInstalled: false,
};

sharedState[stateKey] = state;

const trackedDirectories = state.trackedDirectories;
const handledSignals = ['SIGHUP', 'SIGINT', 'SIGTERM'] as const;

const errorCode = (error: unknown): string | undefined => {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return undefined;
  }

  return String(error.code);
};

const describeRemovalFailure = ({ directory, error }: RemovalFailure): string => {
  const code = errorCode(error);
  const message = error instanceof Error ? error.message : String(error);
  const reason = code === undefined ? message : `${code}: ${message}`;

  return `Could not remove tracked temporary directory ${JSON.stringify(directory)}: ${reason}`;
};

const reportRemovalFailures = (failures: RemovalFailure[]): void => {
  const message = `${failures.map(describeRemovalFailure).join('\n')}\n`;

  try {
    writeSync(process.stderr.fd, message);
  } catch {
    // No channel remains when stderr is closed, and a throw in an exit or signal handler would
    // change the exit code or stop the signal from being raised again.
  }
};

const removeTrackedDirectories = (): void => {
  const failures: RemovalFailure[] = [];

  for (const directory of trackedDirectories) {
    try {
      rmSync(directory, { recursive: true, force: true });
    } catch (error) {
      failures.push({ directory, error });
    }
  }

  if (failures.length > 0) {
    reportRemovalFailures(failures);
  }
};

const installExitHandlers = (): void => {
  process.on('exit', removeTrackedDirectories);

  for (const signal of handledSignals) {
    const handleSignal = () => {
      removeTrackedDirectories();
      process.off(signal, handleSignal);
      process.kill(process.pid, signal);
    };

    process.on(signal, handleSignal);
  }
};

const installOnce = (): void => {
  if (state.handlersInstalled) {
    return;
  }

  state.handlersInstalled = true;
  installExitHandlers();
};

export const trackTemporaryDirectory = (directory: string): void => {
  installOnce();
  trackedDirectories.add(directory);
};

export const forgetTemporaryDirectory = (directory: string): void => {
  trackedDirectories.delete(directory);
};

const removeTemporaryDirectory = (directory: string): void => {
  rmSync(directory, { recursive: true, force: true });
  forgetTemporaryDirectory(directory);
};

// Vitest ignores a hook registered inside another hook, so call this during suite definition.
export const suiteCleanup = (): SuiteCleanup => {
  const cleanups: Cleanup[] = [];

  afterAll(async () => {
    for (const cleanup of cleanups.toReversed()) {
      await cleanup();
    }
  });

  return (cleanup) => {
    cleanups.push(cleanup);
  };
};

export const temporaryDirectory = (
  onTestFinished: (cleanup: () => void) => void,
  prefix: string,
): string => {
  const directory = mkdtempSync(join(tmpdir(), prefix));

  trackTemporaryDirectory(directory);

  onTestFinished(() => {
    removeTemporaryDirectory(directory);
  });

  return directory;
};
