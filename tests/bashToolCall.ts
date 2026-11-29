import type { ToolCallEvent } from '@earendil-works/pi-coding-agent';

// The event Pi sends for a bash tool call, so a guard test needs no running session.
export const makeBashEvent = (command: string): ToolCallEvent => ({
  type: 'tool_call',
  toolCallId: 'tool-call-1',
  toolName: 'bash',
  input: { command },
});
