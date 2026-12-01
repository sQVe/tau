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
  | { kind: 'read'; runsPi: boolean; sameCheckout: boolean };

export type RefusedHolderPlan = 'take-over' | 'refuse';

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

const holderIsLive = (terminal: HolderTerminalFact): boolean => {
  if (terminal.kind === 'none') {
    return true;
  }

  return terminal.runsPi && terminal.sameCheckout;
};

export const decideRefusedHolder = (terminal: HolderTerminalFact): RefusedHolderPlan =>
  holderIsLive(terminal) ? 'refuse' : 'take-over';

export const decideClaimResponse = (reason: StartReason): ClaimResponse =>
  isNewSession(reason) ? 'exit' : 'warn';

export const decideClaimShutdown = (reason: string): ClaimShutdownPlan =>
  reason === 'quit' ? 'release' : 'keep';
