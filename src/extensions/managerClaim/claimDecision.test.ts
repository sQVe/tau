import { expect, it } from 'vitest';

import {
  decideClaimFailure,
  decideClaimShutdown,
  decideClaimStart,
  decideRefusedStart,
  isClaimEligible,
} from './claimDecision.js';
import type {
  ClaimFailurePlan,
  ClaimShutdownPlan,
  ClaimStartFacts,
  ClaimStartPlan,
  HolderTerminalFact,
  RefusedStartPlan,
  StartReason,
} from './claimDecision.js';

const eligibilityTable: { name: string; role: string; mode: string; expected: boolean }[] = [
  { name: 'a lead in tui', role: 'lead', mode: 'tui', expected: true },
  { name: 'a worker in tui', role: 'worker', mode: 'tui', expected: false },
  { name: 'an architect in tui', role: 'architect', mode: 'tui', expected: false },
  { name: 'a lead in rpc', role: 'lead', mode: 'rpc', expected: false },
  { name: 'a lead in json', role: 'lead', mode: 'json', expected: false },
  { name: 'a lead in print', role: 'lead', mode: 'print', expected: false },
];

it.for(eligibilityTable)('decides eligibility: $name', ({ role, mode, expected }) => {
  expect(isClaimEligible({ role, mode })).toBe(expected);
});

const startTable: { name: string; facts: ClaimStartFacts; expected: ClaimStartPlan }[] = [
  {
    name: 'skips outside a repository',
    facts: { root: undefined, heldRoot: undefined },
    expected: 'skip',
  },
  {
    name: 'takes the claim when none is held',
    facts: { root: '/repo', heldRoot: undefined },
    expected: 'take',
  },
  {
    name: 'keeps its own claim',
    facts: { root: '/repo', heldRoot: '/repo' },
    expected: 'keep',
  },
  {
    name: 'keeps its claim outside a repository',
    facts: { root: undefined, heldRoot: '/repo' },
    expected: 'keep',
  },
  {
    name: "keeps another checkout's claim",
    facts: { root: '/other', heldRoot: '/repo' },
    expected: 'keep-elsewhere',
  },
];

it.for(startTable)('decides a claim start: $name', ({ facts, expected }) => {
  expect(decideClaimStart(facts)).toBe(expected);
});

const startReasons: StartReason[] = ['startup', 'reload', 'new', 'resume', 'fork'];

const terminalFacts: {
  name: string;
  terminal: HolderTerminalFact;
  newSessionPlan: RefusedStartPlan;
  laterPlan: RefusedStartPlan;
}[] = [
  {
    name: 'live Pi in the checkout',
    terminal: { kind: 'read', runsPi: true, sameCheckout: true },
    newSessionPlan: 'exit',
    laterPlan: 'warn',
  },
  {
    name: 'no terminal',
    terminal: { kind: 'none' },
    newSessionPlan: 'exit',
    laterPlan: 'warn',
  },
  {
    name: 'not Pi',
    terminal: { kind: 'read', runsPi: false, sameCheckout: true },
    newSessionPlan: 'take-over',
    laterPlan: 'take-over',
  },
  {
    name: 'Pi in another checkout',
    terminal: { kind: 'read', runsPi: true, sameCheckout: false },
    newSessionPlan: 'take-over',
    laterPlan: 'take-over',
  },
  {
    name: 'gone',
    terminal: { kind: 'read', runsPi: false, sameCheckout: false },
    newSessionPlan: 'take-over',
    laterPlan: 'take-over',
  },
  {
    name: 'read failed',
    terminal: { kind: 'read-failed' },
    newSessionPlan: 'exit-failed',
    laterPlan: 'warn-failed',
  },
];

const isNewSession = (reason: StartReason): boolean => reason === 'startup' || reason === 'resume';

const refusedTable: {
  reason: StartReason;
  name: string;
  terminal: HolderTerminalFact;
  expected: RefusedStartPlan;
}[] = startReasons.flatMap((reason) =>
  terminalFacts.map(({ name, terminal, newSessionPlan, laterPlan }) => ({
    reason,
    name,
    terminal,
    expected: isNewSession(reason) ? newSessionPlan : laterPlan,
  })),
);

it.for(refusedTable)(
  'decides a refused start: $reason with $name',
  ({ reason, terminal, expected }) => {
    expect(decideRefusedStart({ reason, terminal })).toBe(expected);
  },
);

const failureTable: { reason: StartReason; expected: ClaimFailurePlan }[] = startReasons.map(
  (reason) => ({ reason, expected: isNewSession(reason) ? 'exit-failed' : 'warn-failed' }),
);

it.for(failureTable)('decides a claim failure on $reason', ({ reason, expected }) => {
  expect(decideClaimFailure(reason)).toBe(expected);
});

const shutdownTable: { reason: string; expected: ClaimShutdownPlan }[] = [
  { reason: 'quit', expected: 'release' },
  { reason: 'reload', expected: 'keep' },
  { reason: 'new', expected: 'keep' },
  { reason: 'resume', expected: 'keep' },
  { reason: 'fork', expected: 'keep' },
];

it.for(shutdownTable)('decides a $reason shutdown', ({ reason, expected }) => {
  expect(decideClaimShutdown(reason)).toBe(expected);
});
