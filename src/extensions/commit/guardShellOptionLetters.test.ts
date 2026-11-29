import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, it, onTestFinished } from 'vitest';

import { makeBashEvent } from '../../../tests/bashToolCallHarness.js';
import { temporaryDirectory } from '../../../tests/temporaryDirectoryHarness.js';
import { commitGuardReason, guardToolCall } from './guard.js';

const guard = (command: string, cwd: string) => guardToolCall(makeBashEvent(command), { cwd });

const blocked = { block: true, reason: commitGuardReason };

it('blocks the code word after +c', () => {
  expect(guard("bash +c 'git commit -m x'", process.cwd())).toEqual(blocked);
});

it('blocks the code word after a value letter and a later c', () => {
  expect(guard("bash -oc posix 'git commit -m x'", process.cwd())).toEqual(blocked);
});

it('blocks the code word after a c letter and a later value letter', () => {
  expect(guard("bash -co pipefail 'git commit -m x'", process.cwd())).toEqual(blocked);
});

it('blocks a git commit heredoc that +s leaves as standard input', () => {
  const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-shell-option-letters-');

  writeFileSync(join(directory, 'script.sh'), 'echo harmless\n');

  const command = "bash +s script.sh <<'EOF'\ngit commit -m x\nEOF";

  expect(guard(command, directory)).toEqual(blocked);
});

it('blocks a file after a word whose value letters the shells disagree on', () => {
  const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-shell-option-letters-');

  writeFileSync(join(directory, 'script.sh'), 'echo harmless\n');

  expect(guard('bash -ocdablevars script.sh', directory)).toEqual(blocked);
});

it('blocks a file whose +s may read standard input from an unresolvable path', () => {
  const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-shell-option-letters-');

  writeFileSync(join(directory, 'script.sh'), 'echo harmless\n');

  expect(guard('bash +s script.sh < $FILE', directory)).toEqual(blocked);
});

it('allows code after a separate shell option value without a commit', () => {
  const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

  expect(guard("bash -o pipefail -c 'git status'", directory)).toBeUndefined();
});

it('blocks code after a capital -O word', () => {
  expect(guard("bash -O nocasematch -c 'git status'", process.cwd())).toEqual(blocked);
});

it('blocks a script after a capital -O word', () => {
  const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-shell-option-letters-');

  writeFileSync(join(directory, 'x.sh'), 'git commit -m x\n');
  writeFileSync(join(directory, 'y.sh'), 'echo harmless\n');

  expect(guard('sh -O x.sh y.sh', directory)).toEqual(blocked);
});

it('blocks a committing extglob that a capital -O brace may run', () => {
  const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-shell-option-letters-');

  writeFileSync(join(directory, 'extglob'), 'git commit -m x\n');

  expect(guard('sh {-O,extglob}', directory)).toEqual(blocked);
});
