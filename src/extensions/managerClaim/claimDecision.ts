export type StartReason = 'startup' | 'reload' | 'new' | 'resume' | 'fork';

export interface EligibilityFacts {
  role: string;
  mode: string;
}

export interface ClaimStartFacts {
  root: string | undefined;
  heldRoot: string | undefined;
}

export type ClaimStartPlan = 'skip' | 'keep' | 'keep-elsewhere' | 'take';

export type HolderTerminalFact =
  | { kind: 'none' }
  | { kind: 'read-failed' }
  | { kind: 'read'; runsPi: boolean; sameCheckout: boolean };

export interface RefusedStartFacts {
  reason: StartReason;
  terminal: HolderTerminalFact;
}

export type RefusedStartPlan = 'take-over' | 'exit' | 'warn' | 'exit-failed' | 'warn-failed';

export type ClaimFailurePlan = 'exit-failed' | 'warn-failed';

export type ClaimShutdownPlan = 'release' | 'keep';

// Only an interactive manager session claims a checkout. Workers and architects run inside a
// manager, and a non-interactive Pi has no prompt to hold.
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
      return 'keep';
    }

    return 'keep-elsewhere';
  }

  return root === undefined ? 'skip' : 'take';
};

const holderIsLive = (terminal: HolderTerminalFact): boolean => {
  if (terminal.kind === 'none') {
    return true;
  }

  return terminal.kind === 'read' && terminal.runsPi && terminal.sameCheckout;
};

export const decideRefusedStart = ({ reason, terminal }: RefusedStartFacts): RefusedStartPlan => {
  if (terminal.kind === 'read-failed') {
    return isNewSession(reason) ? 'exit-failed' : 'warn-failed';
  }

  if (holderIsLive(terminal)) {
    return isNewSession(reason) ? 'exit' : 'warn';
  }

  return 'take-over';
};

export const decideClaimFailure = (reason: StartReason): ClaimFailurePlan =>
  isNewSession(reason) ? 'exit-failed' : 'warn-failed';

// A reload or a new session runs in the process that already holds the claim, so only quit frees it.
export const decideClaimShutdown = (reason: string): ClaimShutdownPlan =>
  reason === 'quit' ? 'release' : 'keep';
