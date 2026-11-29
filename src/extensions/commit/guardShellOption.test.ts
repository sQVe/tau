import { expect, it } from 'vitest';

import { makeBashEvent } from '../../../tests/bashToolCallHarness.js';
import { commitGuardReason, guardToolCall } from './guard.js';

const guard = (command: string) => guardToolCall(makeBashEvent(command), { cwd: process.cwd() });

it('blocks a shell that --stdin makes read its code from the heredoc', () => {
  expect(guard("bash --stdin <<'EOF'\ngit commit -m x\nEOF")).toEqual({
    block: true,
    reason: commitGuardReason,
  });
});

it('reads a shell that --stdin makes read the terminal instead of the file operand', () => {
  expect(guard('bash --stdin script.sh')).toBeUndefined();
});
