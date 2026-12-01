import { expect, it } from 'vitest';

import {
  decideClaimResponse,
  decideClaimShutdown,
  decideClaimStart,
  decideHolderRound,
  decideRefusedHolder,
  decideRefusedStart,
  isClaimEligible,
} from './claimDecision.js';
import type {
  ClaimResponse,
  ClaimShutdownPlan,
  ClaimStartFacts,
  ClaimStartPlan,
  HolderProcessFact,
  HolderRoundPlan,
  HolderTerminalFact,
  RefusedHolderPlan,
  RefusedStartPlan,
  StartReason,
} from './claimDecision.js';

type CrossedRow =
  | { reason: StartReason; situation: string; kind: 'held'; expected: ClaimStartPlan['kind'] }
  | {
      reason: StartReason;
      situation: string;
      kind: 'refused';
      terminal: HolderTerminalFact;
      holderProcess: HolderProcessFact;
      expected: RefusedStartPlan;
    };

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
    expected: { kind: 'skip' },
  },
  {
    name: 'takes the claim when none is held',
    facts: { root: '/repo', heldRoot: undefined },
    expected: { kind: 'take', root: '/repo' },
  },
  {
    name: 'keeps its own claim',
    facts: { root: '/repo', heldRoot: '/repo' },
    expected: { kind: 'keep' },
  },
  {
    name: 'keeps its claim outside a repository',
    facts: { root: undefined, heldRoot: '/repo' },
    expected: { kind: 'keep' },
  },
  {
    name: "keeps another checkout's claim",
    facts: { root: '/other', heldRoot: '/repo' },
    expected: { kind: 'keep-elsewhere', root: '/other' },
  },
];

it.for(startTable)('decides a claim start: $name', ({ facts, expected }) => {
  expect(decideClaimStart(facts)).toEqual(expected);
});

const holderTable: {
  name: string;
  terminal: HolderTerminalFact;
  holderProcess: HolderProcessFact;
  expected: RefusedHolderPlan;
}[] = [
  {
    name: 'live Pi in the checkout',
    terminal: { kind: 'read', runsPi: true, sameCheckout: true },
    holderProcess: 'not-stopped',
    expected: 'refuse',
  },
  {
    name: 'no terminal',
    terminal: { kind: 'none' },
    holderProcess: 'not-stopped',
    expected: 'refuse',
  },
  {
    name: 'not Pi',
    terminal: { kind: 'read', runsPi: false, sameCheckout: true },
    holderProcess: 'not-stopped',
    expected: 'take-over',
  },
  {
    name: 'Pi in another checkout',
    terminal: { kind: 'read', runsPi: true, sameCheckout: false },
    holderProcess: 'not-stopped',
    expected: 'take-over',
  },
  {
    name: 'gone',
    terminal: { kind: 'read', runsPi: false, sameCheckout: false },
    holderProcess: 'not-stopped',
    expected: 'take-over',
  },
  {
    name: 'a missing terminal',
    terminal: { kind: 'not-found' },
    holderProcess: 'not-stopped',
    expected: 'take-over',
  },
  {
    name: 'a missing terminal with a stopped process',
    terminal: { kind: 'not-found' },
    holderProcess: 'stopped',
    expected: 'refuse',
  },
];

it.for(holderTable)('decides a refused holder: $name', ({ terminal, holderProcess, expected }) => {
  expect(decideRefusedHolder(terminal, holderProcess)).toBe(expected);
});

const startReasons: StartReason[] = ['startup', 'reload', 'new', 'resume', 'fork'];

const responseOf: Record<StartReason, ClaimResponse> = {
  startup: 'exit',
  resume: 'exit',
  reload: 'warn',
  new: 'warn',
  fork: 'warn',
};

const takeOverTerminals: { situation: string; terminal: HolderTerminalFact }[] = [
  {
    situation: 'a dead holder',
    terminal: { kind: 'read', runsPi: false, sameCheckout: false },
  },
  {
    situation: 'a non-Pi holder',
    terminal: { kind: 'read', runsPi: false, sameCheckout: true },
  },
  {
    situation: 'a holder in another checkout',
    terminal: { kind: 'read', runsPi: true, sameCheckout: false },
  },
];

const takeOverProcessRows = (
  reason: StartReason,
  response: ClaimResponse,
  failure: RefusedStartPlan,
): CrossedRow[] =>
  takeOverTerminals.flatMap(({ situation, terminal }) => {
    const rows: CrossedRow[] = [
      {
        reason,
        situation: `${situation} with a stopped process`,
        kind: 'refused',
        terminal,
        holderProcess: 'stopped',
        expected: response,
      },
      {
        reason,
        situation: `${situation} with a failed process read`,
        kind: 'refused',
        terminal,
        holderProcess: 'read-failed',
        expected: failure,
      },
    ];

    return rows;
  });

const crossedTable: CrossedRow[] = startReasons.flatMap((reason) => {
  const response = responseOf[reason];
  const failure: RefusedStartPlan = response === 'exit' ? 'exit-failed' : 'warn-failed';

  return [
    { reason, situation: 'a held claim', kind: 'held', expected: 'keep' },
    {
      reason,
      situation: 'a missing holder terminal',
      kind: 'refused',
      terminal: { kind: 'not-found' },
      holderProcess: 'not-stopped',
      expected: 'take-over',
    },
    {
      reason,
      situation: 'a live holder',
      kind: 'refused',
      terminal: { kind: 'read', runsPi: true, sameCheckout: true },
      holderProcess: 'not-stopped',
      expected: response,
    },
    {
      reason,
      situation: 'a stopped holder',
      kind: 'refused',
      terminal: { kind: 'read', runsPi: false, sameCheckout: true },
      holderProcess: 'stopped',
      expected: response,
    },
    {
      reason,
      situation: 'a stopped holder whose terminal still runs Pi',
      kind: 'refused',
      terminal: { kind: 'read', runsPi: true, sameCheckout: true },
      holderProcess: 'stopped',
      expected: response,
    },
    {
      reason,
      situation: 'a dead holder',
      kind: 'refused',
      terminal: { kind: 'read', runsPi: false, sameCheckout: false },
      holderProcess: 'not-stopped',
      expected: 'take-over',
    },
    {
      reason,
      situation: 'a non-Pi holder',
      kind: 'refused',
      terminal: { kind: 'read', runsPi: false, sameCheckout: true },
      holderProcess: 'not-stopped',
      expected: 'take-over',
    },
    {
      reason,
      situation: 'a holder in another checkout',
      kind: 'refused',
      terminal: { kind: 'read', runsPi: true, sameCheckout: false },
      holderProcess: 'not-stopped',
      expected: 'take-over',
    },
    {
      reason,
      situation: 'a holder without a terminal',
      kind: 'refused',
      terminal: { kind: 'none' },
      holderProcess: 'not-stopped',
      expected: response,
    },
    {
      reason,
      situation: 'a failed holder terminal read',
      kind: 'refused',
      terminal: { kind: 'read-failed' },
      holderProcess: 'not-stopped',
      expected: failure,
    },
    {
      reason,
      situation: 'a failed holder process read',
      kind: 'refused',
      terminal: { kind: 'read', runsPi: false, sameCheckout: true },
      holderProcess: 'read-failed',
      expected: failure,
    },
    ...takeOverProcessRows(reason, response, failure),
  ];
});

it.for(crossedTable)('decides a start on $reason with $situation', (row) => {
  const outcome =
    row.kind === 'held'
      ? decideClaimStart({ root: '/repo', heldRoot: '/repo' }).kind
      : decideRefusedStart({
          reason: row.reason,
          terminal: row.terminal,
          holderProcess: row.holderProcess,
        });

  expect(outcome).toBe(row.expected);
});

const responseTable: { reason: StartReason; expected: ClaimResponse }[] = startReasons.map(
  (reason) => ({ reason, expected: responseOf[reason] }),
);

it.for(responseTable)('decides a claim response on $reason', ({ reason, expected }) => {
  expect(decideClaimResponse(reason)).toBe(expected);
});

const holderRoundTable: {
  name: string;
  terminal: HolderTerminalFact;
  holderProcess: HolderProcessFact;
  roundsRead: number;
  expected: HolderRoundPlan;
}[] = [
  {
    name: 'takes over a missing terminal in one round',
    terminal: { kind: 'not-found' },
    holderProcess: 'not-stopped',
    roundsRead: 0,
    expected: { kind: 'take-over' },
  },
  {
    name: 'rereads a dead terminal after 500 ms',
    terminal: { kind: 'read', runsPi: false, sameCheckout: false },
    holderProcess: 'not-stopped',
    roundsRead: 0,
    expected: { kind: 'reread', waitMilliseconds: 500 },
  },
  {
    name: 'rereads a non-Pi terminal after 1000 ms',
    terminal: { kind: 'read', runsPi: false, sameCheckout: true },
    holderProcess: 'not-stopped',
    roundsRead: 1,
    expected: { kind: 'reread', waitMilliseconds: 1000 },
  },
  {
    name: 'rereads a Pi terminal in another checkout after 2000 ms',
    terminal: { kind: 'read', runsPi: true, sameCheckout: false },
    holderProcess: 'not-stopped',
    roundsRead: 2,
    expected: { kind: 'reread', waitMilliseconds: 2000 },
  },
  {
    name: 'takes over after the last reread',
    terminal: { kind: 'read', runsPi: false, sameCheckout: false },
    holderProcess: 'not-stopped',
    roundsRead: 3,
    expected: { kind: 'take-over' },
  },
  {
    name: 'refuses a live holder at once',
    terminal: { kind: 'read', runsPi: true, sameCheckout: true },
    holderProcess: 'not-stopped',
    roundsRead: 0,
    expected: { kind: 'refuse' },
  },
  {
    name: 'refuses a stopped holder at once',
    terminal: { kind: 'read', runsPi: false, sameCheckout: true },
    holderProcess: 'stopped',
    roundsRead: 0,
    expected: { kind: 'refuse' },
  },
  {
    name: 'fails on a failed terminal read at once',
    terminal: { kind: 'read-failed' },
    holderProcess: 'not-stopped',
    roundsRead: 0,
    expected: { kind: 'failed' },
  },
  {
    name: 'fails on a failed process read at once',
    terminal: { kind: 'read', runsPi: false, sameCheckout: true },
    holderProcess: 'read-failed',
    roundsRead: 0,
    expected: { kind: 'failed' },
  },
  {
    name: 'refuses a holder without a terminal at once',
    terminal: { kind: 'none' },
    holderProcess: 'not-stopped',
    roundsRead: 0,
    expected: { kind: 'refuse' },
  },
];

it.for(holderRoundTable)('decides a holder round: $name', (row) => {
  const plan = decideHolderRound(
    { reason: 'startup', terminal: row.terminal, holderProcess: row.holderProcess },
    row.roundsRead,
  );

  expect(plan).toEqual(row.expected);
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
