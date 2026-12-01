export type StartReason = 'startup' | 'reload' | 'new' | 'resume' | 'fork';

export interface EligibilityFacts {
  role: string;
  mode: string;
}

export interface ClaimStartFacts {
  root: string | undefined;
  heldRoot: string | undefined;
}

export type ClaimStartPlan =
  | { kind: 'skip' }
  | { kind: 'keep' }
  | { kind: 'keep-elsewhere'; root: string }
  | { kind: 'take'; root: string };

export type HolderTerminalFact =
  | { kind: 'none' }
  | { kind: 'not-found' }
  | { kind: 'read'; runsPi: boolean; sameCheckout: boolean }
  | { kind: 'read-failed' };

export type HolderProcessFact = 'stopped' | 'not-stopped' | 'read-failed';

export type RefusedHolderPlan = 'take-over' | 'refuse' | 'failed';

export type RefusedStartPlan = 'exit' | 'warn' | 'take-over' | 'exit-failed' | 'warn-failed';

export interface RefusedStartFacts {
  reason: StartReason;
  terminal: HolderTerminalFact;
  holderProcess: HolderProcessFact;
}

export type HolderRoundPlan =
  | { kind: 'take-over' }
  | { kind: 'refuse' }
  | { kind: 'failed' }
  | { kind: 'reread'; waitMilliseconds: number };

export type ClaimResponse = 'exit' | 'warn';

export type ClaimShutdownPlan = 'release' | 'keep';

export const isClaimEligible = ({ role, mode }: EligibilityFacts): boolean => {
  if (role === 'worker' || role === 'architect') {
    return false;
  }

  return mode === 'tui';
};

const isNewSession = (reason: StartReason): boolean => reason === 'startup' || reason === 'resume';

export const decideClaimStart = ({ root, heldRoot }: ClaimStartFacts): ClaimStartPlan => {
  if (heldRoot !== undefined) {
    if (root === undefined || root === heldRoot) {
      return { kind: 'keep' };
    }

    return { kind: 'keep-elsewhere', root };
  }

  return root === undefined ? { kind: 'skip' } : { kind: 'take', root };
};

export const holderTerminalIsLive = (terminal: HolderTerminalFact): boolean => {
  if (terminal.kind === 'none') {
    return true;
  }

  return terminal.kind === 'read' && terminal.runsPi && terminal.sameCheckout;
};

export const decideRefusedHolder = (
  terminal: HolderTerminalFact,
  holderProcess: HolderProcessFact,
): RefusedHolderPlan => {
  if (terminal.kind === 'read-failed' || holderProcess === 'read-failed') {
    return 'failed';
  }

  return holderTerminalIsLive(terminal) || holderProcess === 'stopped' ? 'refuse' : 'take-over';
};

export const decideClaimResponse = (reason: StartReason): ClaimResponse =>
  isNewSession(reason) ? 'exit' : 'warn';

const failurePlan = (response: ClaimResponse): RefusedStartPlan =>
  response === 'exit' ? 'exit-failed' : 'warn-failed';

export const decideRefusedStart = ({
  reason,
  terminal,
  holderProcess,
}: RefusedStartFacts): RefusedStartPlan => {
  const holder = decideRefusedHolder(terminal, holderProcess);

  if (holder === 'take-over') {
    return 'take-over';
  }

  const response = decideClaimResponse(reason);

  return holder === 'failed' ? failurePlan(response) : response;
};

export const decideClaimShutdown = (reason: string): ClaimShutdownPlan =>
  reason === 'quit' ? 'release' : 'keep';

// A holder whose terminal shows no live Pi is reread after each wait, because Pi may start there or
// a suspended holder may resume. Only a missing terminal in the same hc session is final.
const firstRereadWaitMilliseconds = 500;
const secondRereadWaitMilliseconds = 1000;
const thirdRereadWaitMilliseconds = 2000;

const holderRereadWaitSchedule = [
  firstRereadWaitMilliseconds,
  secondRereadWaitMilliseconds,
  thirdRereadWaitMilliseconds,
] as const;

export const decideHolderRound = (
  facts: RefusedStartFacts,
  roundsRead: number,
): HolderRoundPlan => {
  const plan = decideRefusedStart(facts);

  if (plan === 'exit' || plan === 'warn') {
    return { kind: 'refuse' };
  }

  if (plan === 'exit-failed' || plan === 'warn-failed') {
    return { kind: 'failed' };
  }

  if (facts.terminal.kind === 'not-found') {
    return { kind: 'take-over' };
  }

  const waitMilliseconds = holderRereadWaitSchedule[roundsRead];

  return waitMilliseconds === undefined
    ? { kind: 'take-over' }
    : { kind: 'reread', waitMilliseconds };
};
