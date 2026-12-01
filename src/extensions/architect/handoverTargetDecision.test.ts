import type { ToolCallEvent } from '@earendil-works/pi-coding-agent';
import { expect, it } from 'vitest';

import {
  handoverNeedsAskLeads,
  handoverSendFinal,
  handoverSendTarget,
  handoverTargetRefusal,
} from './handoverTargetDecision.js';
import type { AskLeadRead } from './handoverTargetDecision.js';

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
  askLeads: AskLeadRead;
  refused: boolean;
  mentions: readonly string[];
  absent?: readonly string[];
}[] = [
  {
    name: 'allows a send to the current lead',
    target: 't2',
    final: false,
    leadTerminal: 't2',
    askLeads: { kind: 'skipped' },
    refused: false,
    mentions: [],
  },
  {
    name: 'allows a final send to the current lead',
    target: 't2',
    final: true,
    leadTerminal: 't2',
    askLeads: { kind: 'skipped' },
    refused: false,
    mentions: [],
  },
  {
    name: 'refuses a send to another terminal and names both',
    target: 't1',
    final: false,
    leadTerminal: 't2',
    askLeads: { kind: 'skipped' },
    refused: true,
    mentions: ['t1', 't2'],
  },
  {
    name: 'allows a non-final send to the lead of a live ask',
    target: 't3',
    final: false,
    leadTerminal: 't2',
    askLeads: { kind: 'leads', terminals: ['t3'] },
    refused: false,
    mentions: [],
  },
  {
    name: 'refuses a final send to the lead of a live ask',
    target: 't3',
    final: true,
    leadTerminal: 't2',
    askLeads: { kind: 'leads', terminals: ['t3'] },
    refused: true,
    mentions: ['t3', 't2'],
  },
  {
    name: 'refuses a send to an unknown terminal and names the launch and ask leads',
    target: 't1',
    final: false,
    leadTerminal: 't2',
    askLeads: { kind: 'leads', terminals: ['t3', 't4'] },
    refused: true,
    mentions: ['t1', 't2', 't3', 't4'],
  },
  {
    name: 'refuses a send with no ask records',
    target: 't1',
    final: false,
    leadTerminal: 't2',
    askLeads: { kind: 'leads', terminals: [] },
    refused: true,
    mentions: ['t1', 't2'],
  },
  {
    name: 'refuses a non-final send when the ask leads could not be read and names the lead and the failure',
    target: 't1',
    final: false,
    leadTerminal: 't2',
    askLeads: { kind: 'failed', reason: 'ENOTDIR: not a directory' },
    refused: true,
    mentions: ['t1', 't2', 'ENOTDIR'],
  },
  {
    name: 'refuses a final send to another terminal when the ask leads could not be read',
    target: 't1',
    final: true,
    leadTerminal: 't2',
    askLeads: { kind: 'failed', reason: 'ENOTDIR: not a directory' },
    refused: true,
    mentions: ['t1', 't2'],
  },
  {
    name: 'refuses a send when the ask leads were not read and names no ask lead',
    target: 't1',
    final: false,
    leadTerminal: 't2',
    askLeads: { kind: 'skipped' },
    refused: true,
    mentions: ['t1', 't2'],
    absent: ['live ask'],
  },
  {
    name: 'allows a send when no lead terminal is known',
    target: 't1',
    final: false,
    leadTerminal: null,
    askLeads: { kind: 'skipped' },
    refused: false,
    mentions: [],
  },
  {
    name: 'allows a send when the lead terminal is not set',
    target: 't1',
    final: false,
    leadTerminal: undefined,
    askLeads: { kind: 'skipped' },
    refused: false,
    mentions: [],
  },
  {
    name: 'allows a send when the lead terminal is empty',
    target: 't1',
    final: false,
    leadTerminal: '',
    askLeads: { kind: 'skipped' },
    refused: false,
    mentions: [],
  },
  {
    name: 'allows a call that is not a handover send',
    target: undefined,
    final: false,
    leadTerminal: 't2',
    askLeads: { kind: 'skipped' },
    refused: false,
    mentions: [],
  },
];

it.each(table.map((row) => [row.name, row] as const))('%s', (_name, row) => {
  const refusal = handoverTargetRefusal(row);

  expect(refusal !== undefined).toBe(row.refused);

  for (const mention of row.mentions) {
    expect(refusal).toContain(mention);
  }

  for (const absent of row.absent ?? []) {
    expect(refusal).not.toContain(absent);
  }
});

const readTable: {
  name: string;
  target: string | undefined;
  final: boolean;
  leadTerminal: string | null | undefined;
  expected: boolean;
}[] = [
  {
    name: 'reads the ask leads for a non-final send to another terminal',
    target: 't1',
    final: false,
    leadTerminal: 't2',
    expected: true,
  },
  {
    name: 'skips the ask leads for a final send to another terminal',
    target: 't1',
    final: true,
    leadTerminal: 't2',
    expected: false,
  },
  {
    name: 'skips the ask leads for a send to the launch lead',
    target: 't2',
    final: false,
    leadTerminal: 't2',
    expected: false,
  },
  {
    name: 'skips the ask leads when no lead terminal is known',
    target: 't1',
    final: false,
    leadTerminal: null,
    expected: false,
  },
  {
    name: 'skips the ask leads when the lead terminal is empty',
    target: 't1',
    final: false,
    leadTerminal: '',
    expected: false,
  },
  {
    name: 'skips the ask leads for a call that is not a handover send',
    target: undefined,
    final: false,
    leadTerminal: 't2',
    expected: false,
  },
];

it.each(readTable.map((row) => [row.name, row] as const))('%s', (_name, row) => {
  expect(handoverNeedsAskLeads(row)).toBe(row.expected);
});
