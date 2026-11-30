import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, it, onTestFinished } from 'vitest';

import { makeBashEvent } from '../../../tests/bashToolCallHarness.js';
import { temporaryDirectory } from '../../../tests/temporaryDirectoryHarness.js';
import { commitGuardReason, guardToolCall } from './guard.js';

const guard = (command: string, cwd: string) => guardToolCall(makeBashEvent(command), { cwd });

const blocked = { block: true, reason: commitGuardReason };

it('blocks a nested capital O brace that may run a committing alternative', () => {
  const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-brace-alternative-');

  writeFileSync(join(directory, 'extglob'), 'git commit -m x\n');
  writeFileSync(join(directory, 'commit.sh'), 'echo harmless\n');

  expect(guard('sh {{-O,extglob},commit.sh}', directory)).toEqual(blocked);
});

it('blocks a nested value option that leaves a committing alternative', () => {
  const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-brace-alternative-');

  writeFileSync(join(directory, 'commit.sh'), 'git commit -m x\n');

  expect(guard('sh {{-o,extglob},commit.sh}', directory)).toEqual(blocked);
});

it('blocks the literal file that a brace without a comma names', () => {
  const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-brace-alternative-');

  writeFileSync(join(directory, '{-o}'), 'git commit -m x\n');

  expect(guard('sh {{-o},extglob}', directory)).toEqual(blocked);
});

it('blocks the first alternative of a literal brace', () => {
  const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-brace-alternative-');

  writeFileSync(join(directory, 'commit.sh'), 'git commit -m x\n');

  expect(guard('sh {commit.sh,x}', directory)).toEqual(blocked);
});
