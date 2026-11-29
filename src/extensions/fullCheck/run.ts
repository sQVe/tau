import { spawn } from 'node:child_process';
import { accessSync, constants, fstatSync, statSync } from 'node:fs';
import { open, readFile } from 'node:fs/promises';
import { delimiter, isAbsolute, join } from 'node:path';
import { env } from 'node:process';

import {
  checkStopGraceMilliseconds,
  defaultStopGraceMilliseconds,
  groupState,
  stopGroup,
} from '../../process/process.js';
import type { GroupStop } from '../../process/process.js';
import { ensureTauDirectory } from '../../tauDirectory.js';
import { commandIsIdle } from './idleDecision.js';
import { decideMiseSpawn } from './miseDecision.js';

export interface CheckResult {
  passed: boolean;
  exitCode: number | null;
  signal: string | null;
  idle: boolean;
  logPath: string;
  tail: string;
  // Set when stdout went to its own file, which holds the command's stdout and nothing else.
  stdoutPath?: string;
}

export type CheckOutput = 'combined' | 'report';

export interface CheckOptions {
  root: string;
  argv: string[];
  signal: AbortSignal | undefined;
  onStarted: (groupId: number) => Promise<void>;
  idleLimitMilliseconds: number;
  output: CheckOutput;
  checksPath?: string;
  // How long a stopped command group may ignore SIGTERM before SIGKILL.
  stopGraceMilliseconds?: number;
}

const tailLineCount = 40;

export const readTail = async (logPath: string): Promise<string> => {
  const text = await readFile(logPath, 'utf8');

  return text.trimEnd().split('\n').slice(-tailLineCount).join('\n');
};

const newLogPath = async (root: string, checksPath: string): Promise<string> => {
  const directory = await ensureTauDirectory(root, checksPath);
  const stamp = new Date().toISOString().replaceAll(/[:.]/gu, '-');

  return join(directory, `${stamp}-${process.pid}.log`);
};

const millisecondsPerMinute = 60_000;
const idleLimitMinutes = 2;

export const defaultIdleLimitMilliseconds = idleLimitMinutes * millisecondsPerMinute;

const idlePollCeilingMilliseconds = 1000;
const idlePollsPerLimit = 4;

export const stdoutPathOf = (logPath: string): string => logPath.replace(/\.log$/u, '.stdout');

const miseConfigFiles = ['mise.toml', '.mise.toml', '.tool-versions'] as const;

const isRegularFile = (path: string): boolean => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

const findMiseConfigFile = (root: string): string | undefined =>
  miseConfigFiles.find((name) => isRegularFile(join(root, name)));

// Reads absolute PATH entries only, because a relative entry would resolve against the check's
// working directory rather than the caller's. Extensions cannot share this helper.
const executableOnPath = (name: string): string | undefined => {
  for (const directory of (env.PATH ?? '').split(delimiter)) {
    const candidate = join(directory, name);

    try {
      if (isAbsolute(directory) && statSync(candidate).isFile()) {
        accessSync(candidate, constants.X_OK);

        return candidate;
      }
    } catch {
      // Try the next PATH entry.
    }
  }

  return undefined;
};

export const runCheck = async ({
  root,
  argv,
  signal,
  onStarted,
  idleLimitMilliseconds,
  output,
  checksPath = 'checks',
  stopGraceMilliseconds = defaultStopGraceMilliseconds,
}: CheckOptions): Promise<CheckResult> => {
  checkStopGraceMilliseconds(stopGraceMilliseconds);

  const writesStdoutFile = output === 'report';
  const logPath = await newLogPath(root, checksPath);
  const log = await open(logPath, 'wx');
  const stdoutPath = stdoutPathOf(logPath);
  const stdoutFile = writesStdoutFile ? await open(stdoutPath, 'wx') : undefined;

  // Settles with the record's error, or undefined. The caller releases the lock only after this
  // settles, so the release never races the record's rewrite of the same lock file.
  let recorded: Promise<Error | undefined> = Promise.resolve(undefined);

  const hang = { idle: false };
  let idleMonitor: NodeJS.Timeout | undefined;

  try {
    const miseConfigFile = findMiseConfigFile(root);
    const miseExecutable = miseConfigFile === undefined ? undefined : executableOnPath('mise');

    const spawnPlan = decideMiseSpawn({
      argv,
      root,
      miseConfigFile,
      miseExecutable,
      stateDirectory: join(root, '.tau', 'mise', 'state'),
      cacheDirectory: join(root, '.tau', 'mise', 'cache'),
    });

    if (spawnPlan.environment !== undefined) {
      await ensureTauDirectory(root, 'mise/state');
      await ensureTauDirectory(root, 'mise/cache');
    }

    if (spawnPlan.note !== undefined) {
      await log.write(`${spawnPlan.note}\n`);
    }

    const inheritedEnvironment = { ...env };

    const environment =
      spawnPlan.environment === undefined
        ? undefined
        : { ...inheritedEnvironment, ...spawnPlan.environment };

    const status = await new Promise<{ exitCode: number | null; signal: string | null }>(
      (resolve, reject) => {
        // A process group leader, so a cancel reaches the processes the command starts.
        const child = spawn(spawnPlan.command, spawnPlan.commandArguments, {
          cwd: root,
          stdio: ['ignore', stdoutFile?.fd ?? log.fd, log.fd],
          detached: true,
          ...(environment === undefined ? {} : { env: environment }),
        });

        if (child.pid !== undefined) {
          recorded = onStarted(child.pid).then(
            () => undefined,
            (error: unknown) =>
              error instanceof Error
                ? error
                : new Error('Could not record the command group in the lock.', { cause: error }),
          );
        }

        let stopping: Promise<GroupStop> | undefined;

        const stop = () => {
          stopping ??= stopGroup(child, stopGraceMilliseconds);
        };

        let lastSize = 0;
        let lastOutputAt = Date.now();

        // A command that writes nothing for the idle limit is hung. Stopping it releases the lock.
        idleMonitor = setInterval(
          () => {
            const stdoutSize = stdoutFile === undefined ? 0 : fstatSync(stdoutFile.fd).size;
            const size = fstatSync(log.fd).size + stdoutSize;
            const now = Date.now();

            if (size !== lastSize) {
              lastSize = size;
              lastOutputAt = now;

              return;
            }

            if (commandIsIdle({ now, lastOutputAt, idleLimitMilliseconds })) {
              clearInterval(idleMonitor);
              hang.idle = true;
              stop();
            }
          },
          Math.min(idlePollCeilingMilliseconds, idleLimitMilliseconds / idlePollsPerLimit),
        );

        child.once('error', (error) => {
          reject(error);
        });

        child.once('close', (exitCode, exitSignal) => {
          clearInterval(idleMonitor);
          signal?.removeEventListener('abort', stop);

          // A command that never spawned has no group, and the error event already settled the run.
          const { pid: processId } = child;

          if (processId === undefined) {
            return;
          }

          const finishClose = async () => {
            if (signal?.aborted === true) {
              stop();
              await stopping;

              throw new Error('The check was cancelled and its command has stopped.');
            }

            if ((await groupState(processId)) !== 'gone') {
              stop();
            }

            await stopping;
            resolve({ exitCode, signal: exitSignal });
          };

          finishClose().catch((error: unknown) => {
            const closeError = error instanceof Error ? error : new Error(String(error));

            reject(closeError);
          });
        });

        if (signal?.aborted === true) {
          stop();
        } else {
          signal?.addEventListener('abort', stop, { once: true });
        }
      },
    );

    const recordError = await recorded;

    if (recordError !== undefined) {
      throw recordError;
    }

    const tail = await readTail(logPath);

    return {
      passed: !hang.idle && status.exitCode === 0,
      ...status,
      idle: hang.idle,
      logPath,
      tail,
      ...(writesStdoutFile ? { stdoutPath } : {}),
    };
  } finally {
    clearInterval(idleMonitor);
    await recorded;
    await log.close();
    await stdoutFile?.close();
  }
};
