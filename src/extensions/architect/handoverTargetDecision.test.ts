import type { ToolCallEvent } from '@earendil-works/pi-coding-agent';
import { expect, it } from 'vitest';

import {
  handoverSendFinal,
  handoverSendTarget,
  handoverTargetRefusal,
} from './handoverTargetDecision.js';

const callEvent = (toolName: string, input: unknown): ToolCallEvent =>
  ({ type: 'tool_call', toolCallId: 'tool-call-1', toolName, input }) as unknown as ToolCallEvent;

const sendTable: {
  name: string;
  event: ToolCallEvent;
  expected: string | undefined;
}[] = [
  {
    name: 'reads the target of a handover send',
    event: callEvent('handover', { action: 'send', terminal: 't1' }),
    expected: 't1',
  },
  {
    name: 'allows a call that is not a handover',
    event: callEvent('bash', { action: 'send', terminal: 't1' }),
    expected: undefined,
  },
  {
    name: 'allows a handover call that is not a send',
    event: callEvent('handover', { action: 'read', terminal: 't1' }),
    expected: undefined,
  },
  {
    name: 'allows a handover send without a terminal string',
    event: callEvent('handover', { action: 'send', terminal: 1 }),
    expected: undefined,
  },
  {
    name: 'allows a handover call without an input object',
    event: callEvent('handover', null),
    expected: undefined,
  },
];

it.each(sendTable.map((row) => [row.name, row] as const))('%s', (_name, row) => {
  expect(handoverSendTarget(row.event)).toBe(row.expected);
});

const finalTable: {
  name: string;
  event: ToolCallEvent;
  expected: boolean;
}[] = [
  {
    name: 'reads a final handover send',
    event: callEvent('handover', { action: 'send', terminal: 't1', final: true }),
    expected: true,
  },
  {
    name: 'reads a handover send that is not final',
    event: callEvent('handover', { action: 'send', terminal: 't1', final: false }),
    expected: false,
  },
  {
    name: 'reads a handover send without a final flag',
    event: callEvent('handover', { action: 'send', terminal: 't1' }),
    expected: false,
  },
  {
    name: 'ignores a final flag on another tool',
    event: callEvent('bash', { final: true }),
    expected: false,
  },
  {
    name: 'ignores a final flag without an input object',
    event: callEvent('handover', null),
    expected: false,
  },
];

it.each(finalTable.map((row) => [row.name, row] as const))('%s', (_name, row) => {
  expect(handoverSendFinal(row.event)).toBe(row.expected);
});

const table: {
  name: string;
  target: string | undefined;
  final: boolean;
  leadTerminal: string | null | undefined;
  askLeadTerminals: readonly string[];
  refused: boolean;
  names: readonly string[];
}[] = [
  {
    name: 'allows a send to the current lead',
    target: 't2',
    final: false,
    leadTerminal: 't2',
    askLeadTerminals: [],
    refused: false,
    names: [],
  },
  {
    name: 'allows a final send to the current lead',
    target: 't2',
    final: true,
    leadTerminal: 't2',
    askLeadTerminals: ['t3'],
    refused: false,
    names: [],
  },
  {
    name: 'refuses a send to another terminal and names both',
    target: 't1',
    final: false,
    leadTerminal: 't2',
    askLeadTerminals: [],
    refused: true,
    names: ['t1', 't2'],
  },
  {
    name: 'allows a non-final send to the lead of a live ask',
    target: 't3',
    final: false,
    leadTerminal: 't2',
    askLeadTerminals: ['t3'],
    refused: false,
    names: [],
  },
  {
    name: 'refuses a final send to the lead of a live ask',
    target: 't3',
    final: true,
    leadTerminal: 't2',
    askLeadTerminals: ['t3'],
    refused: true,
    names: ['t3', 't2'],
  },
  {
    name: 'refuses a send to an unknown terminal and names the launch and ask leads',
    target: 't1',
    final: false,
    leadTerminal: 't2',
    askLeadTerminals: ['t3', 't4'],
    refused: true,
    names: ['t1', 't2', 't3', 't4'],
  },
  {
    name: 'refuses a send with no ask records',
    target: 't1',
    final: false,
    leadTerminal: 't2',
    askLeadTerminals: [],
    refused: true,
    names: ['t1', 't2'],
  },
  {
    name: 'allows a send when no lead terminal is known',
    target: 't1',
    final: false,
    leadTerminal: null,
    askLeadTerminals: [],
    refused: false,
    names: [],
  },
  {
    name: 'allows a send when the lead terminal is not set',
    target: 't1',
    final: false,
    leadTerminal: undefined,
    askLeadTerminals: [],
    refused: false,
    names: [],
  },
  {
    name: 'allows a send when the lead terminal is empty',
    target: 't1',
    final: false,
    leadTerminal: '',
    askLeadTerminals: [],
    refused: false,
    names: [],
  },
  {
    name: 'allows a call that is not a handover send',
    target: undefined,
    final: false,
    leadTerminal: 't2',
    askLeadTerminals: [],
    refused: false,
    names: [],
  },
];

it.each(table.map((row) => [row.name, row] as const))('%s', (_name, row) => {
  const refusal = handoverTargetRefusal(row);

  expect(refusal !== undefined).toBe(row.refused);

  for (const terminal of row.names) {
    expect(refusal).toContain(terminal);
  }
});
