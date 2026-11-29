import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, it, onTestFinished } from 'vitest';

import { makeBashEvent } from '../../../tests/bashToolCallHarness.js';
import { temporaryDirectory } from '../../../tests/temporaryDirectoryHarness.js';
import { commitGuardReason, guardToolCall } from './guard.js';

const guard = (command: string, cwd: string) => guardToolCall(makeBashEvent(command), { cwd });

it('blocks a shell that --stdin makes read its code from the heredoc', () => {
  expect(guard("bash --stdin <<'EOF'\ngit commit -m x\nEOF", process.cwd())).toEqual({
    block: true,
    reason: commitGuardReason,
  });
});

it('reads a shell that --stdin makes read the terminal instead of the script file', () => {
  const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-shell-option-');

  writeFileSync(join(directory, 'script.sh'), 'git commit -m x\n');

  expect(guard('bash script.sh', directory)).toEqual({ block: true, reason: commitGuardReason });
  expect(guard('bash --stdin script.sh', directory)).toBeUndefined();
});
