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
