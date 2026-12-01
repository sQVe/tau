import { realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import type { ExtensionContext, SessionStartEvent } from '@earendil-works/pi-coding-agent';

import type { Exec } from '../../command.js';
import { errorMessage } from '../../errors.js';
import { holdFileLock } from '../../fileLock/fileLock.js';
import type { LiveLockHolder } from '../../fileLock/fileLock.js';
import { isGitRepository } from '../../git.js';
import { currentHcSession, currentTerminalAddress, readTerminalForeground } from '../../hc/hc.js';
import { piArgv } from '../../piStart/piStart.js';
import { readProcessStoppedState } from '../../process/process.js';
import { currentRole } from '../../role/role.js';
import { isRecord } from '../../schema/schema.js';
import { describeSessionHolder, exitAfterNotice } from '../../sessionLock/sessionLock.js';
import { ensureTauDirectory, findTauRoot } from '../../tauDirectory.js';
import {
  decideClaimResponse,
  decideClaimShutdown,
  decideClaimStart,
  decideHolderRound,
  holderTerminalIsLive,
  isClaimEligible,
} from './claimDecision.js';
import type {
  ClaimResponse,
  HolderProcessFact,
  HolderRoundPlan,
  HolderTerminalFact,
  StartReason,
} from './claimDecision.js';

interface HeldManagerClaim {
  root: string;
  release: () => Promise<void>;
}

interface ManagerClaimState {
  held: HeldManagerClaim | undefined;
}

interface ClaimLockRequest {
  root: string;
  lockPath: string;
  terminal: string | undefined;
  hcSession: string | undefined;
  reason: StartReason;
  exec: Exec;
}

interface ClaimAttempt {
  request: ClaimLockRequest;
  attempt: number;
  adopt: string | undefined;
}

type ClaimAttemptResult =
  | { kind: 'held'; release: () => Promise<void> }
  | { kind: 'refused'; holder: LiveLockHolder | undefined }
  | { kind: 'failed'; error: unknown };

interface HolderTerminalRead {
  fact: HolderTerminalFact;
  error: unknown;
}

interface HolderProcessRead {
  fact: HolderProcessFact;
  error: unknown;
}

type HolderRoundResult =
  | { kind: 'take-over' }
  | { kind: 'refused' }
  | { kind: 'failed'; error: unknown };

interface HolderRead {
  terminal: HolderTerminalFact;
  holderProcess: HolderProcessFact;
  error: unknown;
}

const claimAttemptLimit = 3;

// Pi loads this module again on a reload, so the held claim lives on globalThis, not in the module.
const stateKey = Symbol.for('tau.managerClaim.held');

const isHeldManagerClaim = (value: unknown): value is HeldManagerClaim =>
  isRecord(value) && typeof value['root'] === 'string' && typeof value['release'] === 'function';

const isManagerClaimState = (value: unknown): value is ManagerClaimState => {
  if (!isRecord(value) || !('held' in value)) {
    return false;
  }

  return value['held'] === undefined || isHeldManagerClaim(value['held']);
};

const sharedState = (): ManagerClaimState => {
  const existing: unknown = Object.getOwnPropertyDescriptor(globalThis, stateKey)?.value;

  if (isManagerClaimState(existing)) {
    return existing;
  }

  const created: ManagerClaimState = { held: undefined };

  Reflect.set(globalThis, stateKey, created);

  return created;
};

const state = sharedState();

const claimRoot = async (cwd: string): Promise<string | undefined> => {
  if (!(await isGitRepository(cwd))) {
    return undefined;
  }

  return realpath(await findTauRoot(cwd, 'manager claim'));
};

const classifyHolderTerminal = async (
  request: ClaimLockRequest,
  holder: LiveLockHolder | undefined,
): Promise<HolderTerminalRead> => {
  const address = holder?.terminal;
  const sameSession = holder?.hcSession === request.hcSession;

  if (address === undefined || !sameSession) {
    return { fact: { kind: 'none' }, error: undefined };
  }

  let foregroundRead: Awaited<ReturnType<typeof readTerminalForeground>>;

  try {
    foregroundRead = await readTerminalForeground(
      { exec: request.exec, cwd: request.root },
      address,
      { timeout: 5000 },
    );
  } catch (error) {
    return { fact: { kind: 'read-failed' }, error };
  }

  if (foregroundRead.kind === 'missing-terminal') {
    return { fact: { kind: 'not-found' }, error: undefined };
  }

  const { foreground } = foregroundRead;

  if (foreground === undefined) {
    return { fact: { kind: 'read', runsPi: false, sameCheckout: false }, error: undefined };
  }

  const runsPi = piArgv(foreground.argv) !== undefined;
  const sameCheckout = (await claimRoot(foreground.cwd)) === request.root;

  return { fact: { kind: 'read', runsPi, sameCheckout }, error: undefined };
};

const terminalReadsNoLivePi = (terminal: HolderTerminalFact): boolean =>
  terminal.kind === 'read' && !holderTerminalIsLive(terminal);

const terminalShowsNoLiveHolder = (terminal: HolderTerminalFact): boolean =>
  terminal.kind === 'not-found' || terminalReadsNoLivePi(terminal);

const readHolderProcess = async (
  terminal: HolderTerminalFact,
  holder: LiveLockHolder | undefined,
): Promise<HolderProcessRead> => {
  if (holder === undefined || !terminalShowsNoLiveHolder(terminal)) {
    return { fact: 'not-stopped', error: undefined };
  }

  try {
    return { fact: await readProcessStoppedState(holder.pid), error: undefined };
  } catch (error) {
    return { fact: 'read-failed', error };
  }
};

const readHolder = async (
  request: ClaimLockRequest,
  holder: LiveLockHolder | undefined,
): Promise<HolderRead> => {
  const terminal = await classifyHolderTerminal(request, holder);
  const holderProcess = await readHolderProcess(terminal.fact, holder);

  return {
    terminal: terminal.fact,
    holderProcess: holderProcess.fact,
    error: terminal.error ?? holderProcess.error,
  };
};

const settleHolderRound = async (
  request: ClaimLockRequest,
  holder: LiveLockHolder | undefined,
  roundsRead: number,
): Promise<HolderRoundResult> => {
  const read = await readHolder(request, holder);

  const plan: HolderRoundPlan = decideHolderRound(
    { reason: request.reason, terminal: read.terminal, holderProcess: read.holderProcess },
    roundsRead,
  );

  if (plan.kind === 'reread') {
    await sleep(plan.waitMilliseconds);

    return settleHolderRound(request, holder, roundsRead + 1);
  }

  if (plan.kind === 'take-over') {
    return { kind: 'take-over' };
  }

  return plan.kind === 'failed' ? { kind: 'failed', error: read.error } : { kind: 'refused' };
};

const attemptManagerClaim = async (attempt: ClaimAttempt): Promise<ClaimAttemptResult> => {
  if (attempt.attempt >= claimAttemptLimit) {
    throw new Error(
      `The manager claim of ${attempt.request.root} changed holders ${String(claimAttemptLimit)} times in a row.`,
    );
  }

  const { request } = attempt;

  const acquired = await holdFileLock({
    lockPath: request.lockPath,
    checkout: request.root,
    terminal: request.terminal,
    ...(attempt.adopt === undefined ? {} : { adopt: attempt.adopt }),
    ...(request.hcSession === undefined ? {} : { hcSession: request.hcSession }),
  });

  if (acquired.kind === 'held') {
    return { kind: 'held', release: acquired.release };
  }

  const retried = { ...attempt, attempt: attempt.attempt + 1, adopt: undefined };

  if (attempt.adopt !== undefined) {
    return attemptManagerClaim(retried);
  }

  const outcome = await settleHolderRound(request, acquired.holder, 0);

  if (outcome.kind === 'take-over') {
    const adopt = acquired.holder?.token ?? '';

    if (adopt === '') {
      return { kind: 'refused', holder: acquired.holder };
    }

    return attemptManagerClaim({ ...retried, adopt });
  }

  if (outcome.kind === 'failed') {
    return { kind: 'failed', error: outcome.error };
  }

  return { kind: 'refused', holder: acquired.holder };
};

const takeManagerClaim = (
  root: string,
  lockPath: string,
  reason: StartReason,
  exec: Exec,
): Promise<ClaimAttemptResult> =>
  attemptManagerClaim({
    request: {
      root,
      lockPath,
      terminal: currentTerminalAddress(),
      hcSession: currentHcSession(),
      reason,
      exec,
    },
    attempt: 0,
    adopt: undefined,
  });

const endSentence = (text: string): string => (/[.!?]$/u.test(text) ? text : `${text}.`);

const failureNotice = (subject: string, error: unknown): string =>
  `Manager claim failed for ${subject}: ${endSentence(errorMessage(error))}`;

const reportNotice = async (
  response: ClaimResponse,
  context: ExtensionContext,
  notice: string,
): Promise<void> => {
  if (response === 'exit') {
    await exitAfterNotice(context, `${notice} This Pi exits.`);

    return;
  }

  context.ui.notify(`${notice} This session holds no manager claim.`, 'warning');
};

const reportRefusal = async (
  reason: StartReason,
  context: ExtensionContext,
  root: string,
  holder: LiveLockHolder | undefined,
): Promise<void> => {
  const notice = `Checkout ${root} already has a manager: ${describeSessionHolder(holder)}.`;

  await reportNotice(decideClaimResponse(reason), context, notice);
};

const reportFailure = async (
  reason: StartReason,
  context: ExtensionContext,
  subject: string,
  error: unknown,
): Promise<void> => {
  await reportNotice(decideClaimResponse(reason), context, failureNotice(subject, error));
};

const reportKeepElsewhere = (context: ExtensionContext, root: string): void => {
  const heldRoot = state.held?.root;

  if (heldRoot === undefined) {
    return;
  }

  context.ui.notify(
    `This Pi manages ${heldRoot}, so it holds no manager claim for ${root}.`,
    'warning',
  );
};

export const claimManagerOnStart = async (
  event: SessionStartEvent,
  context: ExtensionContext,
  exec: Exec,
): Promise<void> => {
  if (!isClaimEligible({ role: currentRole(), mode: context.mode })) {
    return;
  }

  let root: string | undefined;

  try {
    root = await claimRoot(context.cwd);
  } catch (error) {
    await reportFailure(event.reason, context, context.cwd, error);

    return;
  }

  const plan = decideClaimStart({ root, heldRoot: state.held?.root });

  if (plan.kind === 'keep-elsewhere') {
    reportKeepElsewhere(context, plan.root);

    return;
  }

  if (plan.kind !== 'take') {
    return;
  }

  try {
    const directory = await ensureTauDirectory(plan.root, 'manager');
    const attempt = await takeManagerClaim(plan.root, join(directory, 'claim'), event.reason, exec);

    if (attempt.kind === 'held') {
      state.held = { root: plan.root, release: attempt.release };

      return;
    }

    if (attempt.kind === 'refused') {
      await reportRefusal(event.reason, context, plan.root, attempt.holder);

      return;
    }

    await reportFailure(event.reason, context, plan.root, attempt.error);
  } catch (error) {
    await reportFailure(event.reason, context, plan.root, error);
  }
};

export const releaseManagerClaim = async (reason: string): Promise<void> => {
  if (decideClaimShutdown(reason) === 'keep') {
    return;
  }

  const { held } = state;

  state.held = undefined;
  await held?.release();
};
