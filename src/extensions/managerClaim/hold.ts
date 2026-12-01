import { realpath } from 'node:fs/promises';
import { join } from 'node:path';

import type { ExtensionContext, SessionStartEvent } from '@earendil-works/pi-coding-agent';

import type { Exec } from '../../command.js';
import { errorMessage } from '../../errors.js';
import { holdFileLock } from '../../fileLock/fileLock.js';
import type { LiveLockHolder } from '../../fileLock/fileLock.js';
import { isGitRepository } from '../../git.js';
import { currentTerminalAddress, get, HcError } from '../../hc/hc.js';
import type { HcTerminal } from '../../hc/hc.js';
import { piArgv } from '../../piStart/piStart.js';
import { currentRole } from '../../role/role.js';
import { isRecord } from '../../schema/schema.js';
import { describeSessionHolder, exitAfterRefusal } from '../../sessionLock/sessionLock.js';
import { ensureTauDirectory, findTauRoot } from '../../tauDirectory.js';
import {
  decideClaimFailure,
  decideClaimShutdown,
  decideClaimStart,
  decideRefusedStart,
  isClaimEligible,
} from './claimDecision.js';
import type { ClaimFailurePlan, HolderTerminalFact, StartReason } from './claimDecision.js';

interface HeldManagerClaim {
  root: string;
  release: () => Promise<void>;
}

interface ManagerClaimState {
  held: HeldManagerClaim | undefined;
}

interface HolderTerminalRead {
  fact: HolderTerminalFact;
  error: unknown;
}

type ClaimAttempt =
  | { kind: 'held'; release: () => Promise<void> }
  | { kind: 'refused'; plan: 'exit' | 'warn'; holder: LiveLockHolder | undefined }
  | { kind: 'failed'; plan: ClaimFailurePlan; error: unknown };

interface ClaimAttemptContext {
  root: string;
  lockPath: string;
  reason: StartReason;
  exec: Exec;
  terminal: string | undefined;
  attempt: number;
  adopt: string | undefined;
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

const isForegroundCheckout = async (cwd: string, root: string): Promise<boolean> => {
  if (!(await isGitRepository(cwd))) {
    return false;
  }

  return (await realpath(await findTauRoot(cwd, 'manager claim'))) === root;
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

  let terminal: HcTerminal;

  try {
    terminal = await get({ exec, cwd: root }, address, { timeout: 5000 });
  } catch (error) {
    if (error instanceof HcError && error.kind === 'not_found') {
      return { fact: { kind: 'read', runsPi: false, sameCheckout: false }, error: undefined };
    }

    return { fact: { kind: 'read-failed' }, error };
  }

  const { foreground } = terminal;

  if (foreground === undefined || foreground === null) {
    return { fact: { kind: 'read', runsPi: false, sameCheckout: false }, error: undefined };
  }

  const runsPi = piArgv(foreground.argv) !== undefined;
  const sameCheckout = await isForegroundCheckout(foreground.cwd, root);

  return { fact: { kind: 'read', runsPi, sameCheckout }, error: undefined };
};

const attemptManagerClaim = async (context: ClaimAttemptContext): Promise<ClaimAttempt> => {
  if (context.attempt >= claimAttemptLimit) {
    throw new Error(
      `The manager claim of ${context.root} changed holders ${String(claimAttemptLimit)} times in a row.`,
    );
  }

  const acquired = await holdFileLock({
    lockPath: context.lockPath,
    checkout: context.root,
    terminal: context.terminal,
    ...(context.adopt === undefined ? {} : { adopt: context.adopt }),
  });

  if (acquired.kind === 'held') {
    return { kind: 'held', release: acquired.release };
  }

  const retried = { ...context, attempt: context.attempt + 1, adopt: undefined };

  if (context.adopt !== undefined) {
    return attemptManagerClaim(retried);
  }

  const read = await classifyHolderTerminal(context.exec, context.root, acquired.holder);
  const plan = decideRefusedStart({ reason: context.reason, terminal: read.fact });

  if (plan === 'take-over') {
    return attemptManagerClaim({ ...retried, adopt: acquired.holder?.token });
  }

  if (plan === 'exit' || plan === 'warn') {
    return { kind: 'refused', plan, holder: acquired.holder };
  }

  return {
    kind: 'failed',
    plan,
    error: read.error ?? new Error('The manager claim holder could not be read.'),
  };
};

const takeManagerClaim = async (
  root: string,
  lockPath: string,
  reason: StartReason,
  exec: Exec,
): Promise<ClaimAttempt> =>
  attemptManagerClaim({
    root,
    lockPath,
    reason,
    exec,
    terminal: currentTerminalAddress(),
    attempt: 0,
    adopt: undefined,
  });

const endSentence = (text: string): string => (/[.!?]$/u.test(text) ? text : `${text}.`);

const failureNotice = (subject: string, error: unknown): string =>
  `Manager claim failed for ${subject}: ${endSentence(errorMessage(error))}`;

const reportRefusal = async (
  plan: 'exit' | 'warn',
  context: ExtensionContext,
  root: string,
  holder: LiveLockHolder | undefined,
): Promise<void> => {
  const notice = `Checkout ${root} already has a manager: ${describeSessionHolder(holder)}.`;

  if (plan === 'exit') {
    await exitAfterRefusal(context, `${notice} This Pi exits.`);

    return;
  }

  context.ui.notify(`${notice} This session holds no manager claim.`, 'warning');
};

const reportFailure = async (
  reason: StartReason,
  context: ExtensionContext,
  subject: string,
  error: unknown,
): Promise<void> => {
  const notice = failureNotice(subject, error);

  if (decideClaimFailure(reason) === 'exit-failed') {
    await exitAfterRefusal(context, `${notice} This Pi exits.`);

    return;
  }

  context.ui.notify(`${notice} This session holds no manager claim.`, 'warning');
};

const reportKeepElsewhere = (context: ExtensionContext, root: string | undefined): void => {
  const heldRoot = state.held?.root;

  if (heldRoot === undefined || root === undefined) {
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

  if (plan === 'keep-elsewhere') {
    reportKeepElsewhere(context, root);

    return;
  }

  if (plan !== 'take' || root === undefined) {
    return;
  }

  try {
    const directory = await ensureTauDirectory(root, 'manager');
    const attempt = await takeManagerClaim(root, join(directory, 'claim'), event.reason, exec);

    if (attempt.kind === 'held') {
      state.held = { root, release: attempt.release };

      return;
    }

    if (attempt.kind === 'refused') {
      await reportRefusal(attempt.plan, context, root, attempt.holder);

      return;
    }

    await reportFailure(event.reason, context, root, attempt.error);
  } catch (error) {
    await reportFailure(event.reason, context, root, error);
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
