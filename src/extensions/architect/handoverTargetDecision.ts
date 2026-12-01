import type { ToolCallEvent } from '@earendil-works/pi-coding-agent';

import { isRecord } from '../../schema/schema.js';

interface HandoverTargetFacts {
  target: string | undefined;
  final: boolean;
  leadTerminal: string | null | undefined;
  askLeadTerminals: readonly string[];
}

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

export const handoverTargetRefusal = ({
  target,
  final,
  leadTerminal,
  askLeadTerminals,
}: HandoverTargetFacts): string | undefined => {
  if (target === undefined || leadTerminal === null || leadTerminal === undefined) {
    return undefined;
  }

  if (leadTerminal === '' || target === leadTerminal) {
    return undefined;
  }

  if (!final && askLeadTerminals.includes(target)) {
    return undefined;
  }

  const askLeads =
    final || askLeadTerminals.length === 0
      ? ''
      : ` or to the lead of a live ask: ${askLeadTerminals.join(', ')}`;

  return `Blocked handover send to ${target}. Send the handover to the lead terminal ${leadTerminal}${askLeads}.`;
};
