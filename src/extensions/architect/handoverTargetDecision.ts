import type { ToolCallEvent } from '@earendil-works/pi-coding-agent';

import { isRecord } from '../../schema/schema.js';

export type AskLeadRead =
  | { kind: 'skipped' }
  | { kind: 'leads'; terminals: readonly string[] }
  | { kind: 'failed'; reason: string };

interface HandoverTarget {
  target: string | undefined;
  leadTerminal: string | null | undefined;
}

interface HandoverSendFacts extends HandoverTarget {
  final: boolean;
}

interface HandoverTargetFacts extends HandoverSendFacts {
  askLeads: AskLeadRead;
}

interface WrongTarget {
  target: string;
  leadTerminal: string;
}

const wrongTarget = ({ target, leadTerminal }: HandoverTarget): WrongTarget | undefined => {
  if (target === undefined || leadTerminal === null || leadTerminal === undefined) {
    return undefined;
  }

  if (leadTerminal === '' || target === leadTerminal) {
    return undefined;
  }

  return { target, leadTerminal };
};

export const handoverSendTarget = (event: ToolCallEvent): string | undefined => {
  if (event.toolName !== 'handover' || !isRecord(event.input)) {
    return undefined;
  }

  const { action, terminal } = event.input;

  if (action !== 'send' || typeof terminal !== 'string') {
    return undefined;
  }

  return terminal;
};

export const handoverSendFinal = (event: ToolCallEvent): boolean =>
  event.toolName === 'handover' && isRecord(event.input) && event.input.final === true;

export const handoverNeedsAskLeads = (facts: HandoverSendFacts): boolean =>
  !facts.final && wrongTarget(facts) !== undefined;

export const handoverTargetRefusal = ({
  target,
  final,
  leadTerminal,
  askLeads,
}: HandoverTargetFacts): string | undefined => {
  const scope = wrongTarget({ target, leadTerminal });

  if (scope === undefined) {
    return undefined;
  }

  if (!final && askLeads.kind === 'failed') {
    return `Blocked handover send to ${scope.target}. The lead terminals of live asks could not be read: ${askLeads.reason}. Send the handover to the lead terminal ${scope.leadTerminal}, or retry.`;
  }

  const askLeadTerminals = askLeads.kind === 'leads' ? askLeads.terminals : [];

  if (!final && askLeadTerminals.includes(scope.target)) {
    return undefined;
  }

  const askLeadsHint =
    final || askLeadTerminals.length === 0
      ? ''
      : ` or to the lead of a live ask: ${askLeadTerminals.join(', ')}`;

  return `Blocked handover send to ${scope.target}. Send the handover to the lead terminal ${scope.leadTerminal}${askLeadsHint}.`;
};
