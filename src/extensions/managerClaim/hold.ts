import { realpath } from 'node:fs/promises';
import { join } from 'node:path';

import type { ExtensionContext, SessionStartEvent } from '@earendil-works/pi-coding-agent';

import type { Exec } from '../../command.js';
import { errorMessage } from '../../errors.js';
import { holdFileLock } from '../../fileLock/fileLock.js';
import type { LiveLockHolder } from '../../fileLock/fileLock.js';
import { isGitRepository } from '../../git.js';
import { currentTerminalAddress, readForeground } from '../../hc/hc.js';
import type { HcForeground } from '../../hc/hc.js';
import { piArgv } from '../../piStart/piStart.js';
import { readHolderProcessState } from '../../process/process.js';
import { currentRole } from '../../role/role.js';
import { isRecord } from '../../schema/schema.js';
import { describeSessionHolder, exitAfterRefusal } from '../../sessionLock/sessionLock.js';
import { ensureTauDirectory, findTauRoot } from '../../tauDirectory.js';
import {
  decideClaimResponse,
  decideClaimShutdown,
  decideClaimStart,
  decideRefusedStart,
  holderTerminalIsLive,
  isClaimEligible,
} from './claimDecision.js';
import type {
  ClaimResponse,
  HolderProcessFact,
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
  exec: Exec,
  root: string,
  holder: LiveLockHolder | undefined,
): Promise<HolderTerminalRead> => {
  const address = holder?.terminal;

  if (address === undefined) {
    return { fact: { kind: 'none' }, error: undefined };
  }

  let foreground: HcForeground | undefined;

  try {
    foreground = await readForeground({ exec, cwd: root }, address, { timeout: 5000 });
  } catch (error) {
    return { fact: { kind: 'read-failed' }, error };
  }

  if (foreground === undefined) {
    return { fact: { kind: 'read', runsPi: false, sameCheckout: false }, error: undefined };
  }

  const runsPi = piArgv(foreground.argv) !== undefined;
  const sameCheckout = (await claimRoot(foreground.cwd)) === root;

  return { fact: { kind: 'read', runsPi, sameCheckout }, error: undefined };
};

const readHolderProcess = async (
  terminal: HolderTerminalFact,
  holder: LiveLockHolder | undefined,
): Promise<HolderProcessRead> => {
  const readsState =
    terminal.kind === 'read' && !holderTerminalIsLive(terminal) && holder !== undefined;

  if (!readsState) {
    return { fact: 'not-stopped', error: undefined };
  }

  try {
    return { fact: await readHolderProcessState(holder.pid), error: undefined };
  } catch (error) {
    return { fact: 'read-failed', error };
  }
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
  });

  if (acquired.kind === 'held') {
    return { kind: 'held', release: acquired.release };
  }

  const retried = { ...attempt, attempt: attempt.attempt + 1, adopt: undefined };

  if (attempt.adopt !== undefined) {
    return attemptManagerClaim(retried);
  }

  const terminal = await classifyHolderTerminal(request.exec, request.root, acquired.holder);
  const holderProcess = await readHolderProcess(terminal.fact, acquired.holder);

  const plan = decideRefusedStart({
    reason: request.reason,
    terminal: terminal.fact,
    holderProcess: holderProcess.fact,
  });

  if (plan === 'take-over') {
    return attemptManagerClaim({ ...retried, adopt: acquired.holder?.token });
  }

  if (plan === 'exit-failed' || plan === 'warn-failed') {
    return { kind: 'failed', error: terminal.error ?? holderProcess.error };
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
    request: { root, lockPath, terminal: currentTerminalAddress(), reason, exec },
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
    await exitAfterRefusal(context, `${notice} This Pi exits.`);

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
