import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, it, onTestFinished } from 'vitest';

import { makeBashEvent } from '../../../tests/bashToolCallHarness.js';
import { temporaryDirectory } from '../../../tests/temporaryDirectoryHarness.js';
import { commitGuardReason, guardToolCall } from './guard.js';

const guard = (command: string, cwd: string) => guardToolCall(makeBashEvent(command), { cwd });

const blocked = { block: true, reason: commitGuardReason };

it('blocks a script after an option word with a capital O expansion', () => {
  const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-unresolved-option-');

  writeFileSync(join(directory, 'script.sh'), 'git commit -m x\n');

  expect(guard(`bash -O\${EMPTY} extglob script.sh`, directory)).toEqual(blocked);
});

it('blocks a script after an option word with an unresolved letter', () => {
  const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-unresolved-option-');

  writeFileSync(join(directory, 'commit.sh'), 'git commit -m x\n');

  expect(guard(`bash -\${X} extglob commit.sh`, directory)).toEqual(blocked);
});

it('allows the literal code after an option terminator', () => {
  const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-unresolved-option-');

  expect(guard("bash -c -- '-O'", directory)).toBeUndefined();
  expect(guard("bash -c - '-O'", directory)).toBeUndefined();
});
