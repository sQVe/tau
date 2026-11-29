import { stat } from 'node:fs/promises';

import { Type } from 'typebox';
import type { TSchema } from 'typebox';

import {
  checkOutput,
  commandFailure,
  normalizeCancellation,
  parseJson,
  parseJsonObject,
  runCommand,
} from '../command.js';
import type { CommandRuntime } from '../command.js';
import { isMissingFile } from '../errors.js';
import { isGitRepository } from '../git.js';
import { isRecord } from '../schema/schema.js';
import { piArguments } from './piArguments.js';
import type { ReadForegroundArgv } from './startedModel/startedModelReadback.js';
import { readStartedTerminalModel, replyText } from './startedTab.js';

export type PiStartTarget = { space: string } | { name: string };

type PiStartTargetResolver = () => Promise<PiStartTarget>;

interface PiSessionRequest {
  folder: string;
  task: string;
  model: string | undefined;
  session: string | undefined;
  environment: Record<string, string> | undefined;
  argvWrapper?: ((argv: string[]) => string[]) | undefined;
}

interface PiReadbackRequest extends PiSessionRequest {
  readForegroundArgv: ReadForegroundArgv;
}

interface PiStartBaseRequest extends PiReadbackRequest {
  bareRoot: boolean;
  tabName: string;
}

interface PiLaunchRequest extends PiStartBaseRequest {
  target: PiStartTarget;
}

export interface PiStartRequest extends PiStartBaseRequest {
  target: PiStartTarget | PiStartTargetResolver;
}

export interface PiStartRightOfRequest extends PiReadbackRequest {
  pane: string;
  bareRoot: boolean;
}

interface LaunchPlacement {
  command: string;
  destinationFlag: string;
  destination: string;
  tabNameFlag: string;
}

interface PiLaunchFacts {
  exitCode: number | null;
  killed: boolean;
  timedOut: boolean;
  aborted: boolean;
}

interface PiLaunchCompleted extends PiLaunchFacts {
  kind: 'completed';
  reply: string;
  terminal: string;
  model: string;
}

// The terminal exists, but the model readback failed; `error` is the readback's StartedTabError.
interface PiLaunchStartedUnverified extends PiLaunchFacts {
  kind: 'startedUnverified';
  reply: string;
  terminal: string;
  error: unknown;
}

// The launch command threw, failed, or replied without a usable terminal. A failed command can
// still name a live terminal.
interface PiLaunchFailed extends PiLaunchFacts {
  kind: 'failed';
  reply: string | undefined;
  terminal: string | undefined;
  error: unknown;
}

export type PiLaunchResult = PiLaunchCompleted | PiLaunchStartedUnverified | PiLaunchFailed;

interface LaunchCommand {
  command: string;
  commandArguments: string[];
  label: string;
}

type TerminalReply = (
  label: string,
  reply: string,
) => {
  terminal: string | undefined;
  error: unknown;
};

interface PiSessionStarted {
  reply: string;
  target: PiStartTarget;
  terminal: string;
  model: string;
}

type PiSessionStart = { reply: string; target: PiStartTarget } | PiSessionStarted;

interface StartSessionOptions {
  requireTerminal: boolean;
}

export const launchTimeoutMilliseconds = 30_000;

const splitReplySchema = Type.Object({
  pane: Type.String(),
  terminal: Type.String({ minLength: 1 }),
});

const terminalReplySchema = Type.Object({
  terminal: Type.String({ minLength: 1 }),
});

const argvOf = (request: PiSessionRequest, message: string | undefined): string[] => {
  const argv = piArguments({
    model: request.model,
    session: request.session,
    environment: request.environment,
    message,
  });

  return request.argvWrapper === undefined ? argv : request.argvWrapper(argv);
};

const placementOf = (target: PiStartTarget): LaunchPlacement =>
  'space' in target
    ? {
        command: 'tab.new',
        destinationFlag: '--space',
        destination: target.space,
        tabNameFlag: '--name',
      }
    : {
        command: 'space.new',
        destinationFlag: '--name',
        destination: target.name,
        tabNameFlag: '--tab',
      };

const launchArguments = (request: PiStartBaseRequest, placement: LaunchPlacement): string[] => [
  'do',
  placement.command,
  placement.destinationFlag,
  placement.destination,
  '--folder',
  request.folder,
  placement.tabNameFlag,
  request.tabName,
  '--argv',
  JSON.stringify(argvOf(request, undefined)),
  '--task',
  request.task,
  '--focus',
  'false',
];

const splitArguments = (request: PiSessionRequest, pane: string): string[] => [
  'do',
  'pane.split',
  '--direction',
  'right',
  '--pane',
  pane,
  '--argv',
  JSON.stringify(['env', '-C', request.folder, ...argvOf(request, request.task)]),
];

const startArguments = (request: PiStartBaseRequest, target: PiStartTarget): string[] =>
  launchArguments(request, placementOf(target));

const isDirectory = (path: string): Promise<boolean> =>
  stat(path).then(
    (stats) => stats.isDirectory(),
    (error: unknown) => {
      if (isMissingFile(error)) {
        return false;
      }

      throw error;
    },
  );

const isGitCheckout = async (folder: string, bareRoot: boolean): Promise<boolean> => {
  if (!(await isDirectory(folder))) {
    return false;
  }

  return bareRoot || (await isGitRepository(folder));
};

// The abort signal's reason may be a plain value, which would reject with a non-Error.
const normalizeLaunchCancellation = (signal: AbortSignal | undefined, error: unknown): unknown =>
  normalizeCancellation(signal, error, 'The Pi launch was cancelled.');

const throwIfLaunchCancelled = (signal: AbortSignal | undefined): void => {
  try {
    signal?.throwIfAborted();
  } catch (error) {
    throw normalizeLaunchCancellation(signal, error);
  }
};

const requireCheckout = async (
  runtime: CommandRuntime,
  folder: string,
  bareRoot: boolean,
): Promise<void> => {
  if (!(await isGitCheckout(folder, bareRoot))) {
    throw new Error(`start folder is not a Git checkout: ${folder}`);
  }

  throwIfLaunchCancelled(runtime.signal);
};

const launchFacts = (
  runtime: CommandRuntime,
  result: Awaited<ReturnType<CommandRuntime['exec']>>,
): PiLaunchFacts => ({
  exitCode: result.code,
  killed: result.killed,
  timedOut: result.killed,
  aborted: runtime.signal?.aborted === true,
});

const terminalOfRecord = (value: unknown): string | undefined =>
  isRecord(value) ? replyText(value, 'terminal') : undefined;

const launch = async (
  runtime: CommandRuntime,
  command: LaunchCommand,
  terminalOf: TerminalReply,
  request: PiReadbackRequest,
): Promise<PiLaunchResult> => {
  let facts: PiLaunchFacts;
  let reply: string;
  let terminal: string | undefined;
  let failure: unknown;
  const deadline = Date.now() + launchTimeoutMilliseconds;

  try {
    const result = await runtime.exec(command.command, command.commandArguments, {
      cwd: runtime.cwd,
      timeout: launchTimeoutMilliseconds,
    });

    const parsed = terminalOf(command.label, result.stdout);

    facts = launchFacts(runtime, result);
    reply = result.stdout;
    terminal = parsed.terminal;
    failure = commandFailure(command.label, result) ?? parsed.error;
  } catch (error) {
    return {
      kind: 'failed',
      exitCode: null,
      killed: false,
      timedOut: false,
      aborted: runtime.signal?.aborted === true,
      reply: undefined,
      terminal: undefined,
      error: normalizeLaunchCancellation(runtime.signal, error),
    };
  }

  if (terminal === undefined || failure !== undefined) {
    return { ...facts, kind: 'failed', reply, terminal, error: failure };
  }

  try {
    const model = await readStartedTerminalModel(
      { ...request, terminal, deadline, signal: runtime.signal },
      reply,
    );

    return { ...facts, kind: 'completed', reply, terminal, model };
  } catch (error) {
    return {
      ...facts,
      kind: 'startedUnverified',
      reply,
      terminal,
      aborted: runtime.signal?.aborted === true,
      error,
    };
  }
};

const terminalFromReply = (
  schema: TSchema,
  label: string,
  reply: string,
): { terminal: string | undefined; error: unknown } => {
  try {
    const created = parseJson(label, reply);

    checkOutput(label, schema, created);

    return {
      terminal: terminalOfRecord(created),
      error: undefined,
    };
  } catch (error) {
    return { terminal: undefined, error };
  }
};

const spaceTerminal: TerminalReply = (label, reply) =>
  terminalFromReply(terminalReplySchema, label, reply);

const splitTerminal: TerminalReply = (label, reply) =>
  terminalFromReply(splitReplySchema, label, reply);

const isTargetResolver = (
  target: PiStartTarget | PiStartTargetResolver,
): target is PiStartTargetResolver => typeof target === 'function';

export const launchPiSession = async (
  runtime: CommandRuntime,
  request: PiLaunchRequest,
): Promise<PiLaunchResult> => {
  await requireCheckout(runtime, request.folder, request.bareRoot);

  return launch(
    runtime,
    {
      command: 'herdr-app',
      commandArguments: startArguments(request, request.target),
      label: 'herdr-app do',
    },
    spaceTerminal,
    request,
  );
};

export const launchPiSessionRightOf = async (
  runtime: CommandRuntime,
  request: PiStartRightOfRequest,
): Promise<PiLaunchResult> => {
  await requireCheckout(runtime, request.folder, request.bareRoot);

  return launch(
    runtime,
    {
      command: 'herdr-app',
      commandArguments: splitArguments(request, request.pane),
      label: 'herdr-app do pane.split',
    },
    splitTerminal,
    request,
  );
};

async function startSession(
  runtime: CommandRuntime,
  request: PiStartRequest,
  options: { requireTerminal: true },
): Promise<PiSessionStarted>;
async function startSession(
  runtime: CommandRuntime,
  request: PiStartRequest,
  options: { requireTerminal: false },
): Promise<PiSessionStart>;

async function startSession(
  runtime: CommandRuntime,
  request: PiStartRequest,
  options: StartSessionOptions,
): Promise<PiSessionStart> {
  await requireCheckout(runtime, request.folder, request.bareRoot);

  const target = isTargetResolver(request.target) ? await request.target() : request.target;

  // The resolver awaits, so the signal can abort after the checkout check above.
  throwIfLaunchCancelled(runtime.signal);

  const deadline = Date.now() + launchTimeoutMilliseconds;

  const reply = await runCommand(
    runtime,
    'herdr-app',
    startArguments(request, target),
    'herdr-app do',
    { timeout: launchTimeoutMilliseconds },
  );

  const created = options.requireTerminal
    ? parseJson('herdr-app do', reply)
    : parseJsonObject(reply);

  if (options.requireTerminal) {
    checkOutput('herdr-app do', terminalReplySchema, created);
  }

  const terminal = terminalOfRecord(created);

  if (terminal === undefined) {
    return { reply, target };
  }

  // The handover result carries the model, so an abort after the terminal exists reports the started
  // tab instead of a start without a model. A right-of start can return without a model.
  const model = await readStartedTerminalModel(
    { ...request, terminal, deadline, signal: runtime.signal },
    reply,
  );

  return { reply, target, terminal, model };
}

// The lenient variant keeps a non-JSON reply as text, so a caller that does not need a terminal
// still reads the start. `startPiSessionWithTerminal` requires the terminal reply.
export const startPiSession = (
  runtime: CommandRuntime,
  request: PiStartRequest,
): Promise<PiSessionStart> => startSession(runtime, request, { requireTerminal: false });

export const startPiSessionWithTerminal = (
  runtime: CommandRuntime,
  request: PiStartRequest,
): Promise<PiSessionStarted> => startSession(runtime, request, { requireTerminal: true });

export const startPiSessionRightOf = async (
  runtime: CommandRuntime,
  request: PiStartRightOfRequest,
): Promise<{ reply: string; terminal: string; model: string | undefined }> => {
  await requireCheckout(runtime, request.folder, request.bareRoot);

  const deadline = Date.now() + launchTimeoutMilliseconds;

  const reply = await runCommand(
    runtime,
    'herdr-app',
    splitArguments(request, request.pane),
    'herdr-app do pane.split',
    { timeout: launchTimeoutMilliseconds },
  );

  const created = parseJson('herdr-app do pane.split', reply);

  checkOutput('herdr-app do pane.split', splitReplySchema, created);

  const terminal = created.terminal;

  // The split already created the terminal, so an abort that arrived while the command ran still
  // reports it. The readback is skipped because the abort would cancel it.
  if (runtime.signal?.aborted === true) {
    return { reply, terminal, model: undefined };
  }

  const model = await readStartedTerminalModel(
    { ...request, terminal, deadline, signal: runtime.signal },
    reply,
  );

  return { reply, terminal, model };
};
