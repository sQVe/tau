import { chmodSync } from 'node:fs';
import { delimiter, join } from 'node:path';

import { describe, expect, it, onTestFinished } from 'vitest';

import { makeBashEvent } from '../../../tests/bashToolCallHarness.js';
import { temporaryDirectory } from '../../../tests/temporaryDirectoryHarness.js';
import {
  expectOutcome,
  guard,
  permissionsNotEnforced,
  referencesTo,
  withExactPath,
  writeScript,
} from './fixtures/commitGuard.js';

describe('guardToolCall', () => {
  it('uses the inherited PATH when a nested script assigns an unexpandable PATH', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const bin = temporaryDirectory(onTestFinished, 'tau-commit-guard-bin-');

    writeScript(directory, 'outer.sh', 'PATH=$BIN sh tool.sh\n');
    writeScript(bin, 'tool.sh', 'git commit -m x\n');
    withExactPath();

    expectOutcome(makeBashEvent(`PATH=${bin} sh outer.sh`), directory);
  });

  it('blocks when a PATH assignment reaches a nested script', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const bin = temporaryDirectory(onTestFinished, 'tau-commit-guard-bin-');

    writeScript(directory, 'outer.sh', 'sh tool.sh\n');
    writeScript(bin, 'tool.sh', 'git commit -m x\n');
    withExactPath();

    expectOutcome(makeBashEvent(`PATH=${bin} sh outer.sh`), directory);
  });

  it('blocks when a sourced name resolves to a committing file in PATH', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const pathDirectory = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');

    writeScript(directory, 'tool.sh', 'echo hello\n');
    writeScript(pathDirectory, 'tool.sh', 'git commit -m x\n');
    withExactPath(pathDirectory);

    expectOutcome(makeBashEvent('. tool.sh'), directory);
  });

  it('allows a local file named like a command that resolves through PATH', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'git', 'git commit -m x\n');

    expect(guard(makeBashEvent('git status'), directory)).toBeUndefined();
  });

  it('keeps the process PATH entries when an assignment cannot be expanded', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const processDirectory = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');

    writeScript(processDirectory, 'tool.sh', 'git commit -m x\n');
    withExactPath(processDirectory);

    expectOutcome(makeBashEvent('PATH=$PATH . tool.sh'), directory);
  });

  it('keeps the process PATH entries for a tilde assignment', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const processDirectory = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');

    writeScript(processDirectory, 'tool.sh', 'git commit -m x\n');
    withExactPath(processDirectory);

    expectOutcome(makeBashEvent('PATH=~/bin sh tool.sh'), directory);
  });

  it('searches the process PATH entries for an unexpanded mixed assignment', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const pathDirectory = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');
    const processDirectory = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');

    writeScript(processDirectory, 'tool.sh', 'git commit -m x\n');
    withExactPath(processDirectory);

    expectOutcome(makeBashEvent(`PATH=${pathDirectory}${delimiter}$PATH . tool.sh`), directory);
  });

  it('uses the last PATH assignment before the command word', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const first = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');
    const second = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');

    writeScript(second, 'tool.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(`PATH=${first} PATH=${second} sh tool.sh`), directory);
  });

  it('allows when only the first PATH assignment resolves the command', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const first = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');
    const second = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');

    writeScript(first, 'tool.sh', 'git commit -m x\n');

    expect(
      guard(makeBashEvent(`PATH=${first} PATH=${second} sh tool.sh`), directory),
    ).toBeUndefined();
  });

  it('resolves a relative PATH entry against the command directory', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'bin/tool.sh', 'git commit -m x\n');
    withExactPath('bin');

    expectOutcome(makeBashEvent('sh tool.sh'), directory);
  });

  it('resolves a relative PATH entry against a command directory after a cd', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'sub/bin/tool.sh', 'git commit -m x\n');
    withExactPath('bin');

    expectOutcome(makeBashEvent('cd sub && sh tool.sh'), directory);
  });

  it('blocks a script resolved through env PATH=', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const pathDirectory = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');

    writeScript(pathDirectory, 'tool.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(`env PATH=${pathDirectory} sh tool.sh`), directory);
  });

  it('keeps a PATH assignment after another env assignment', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const pathDirectory = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');

    writeScript(pathDirectory, 'tool.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(`env FOO=bar PATH=${pathDirectory} sh tool.sh`), directory);
  });

  it('uses the last PATH assignment among env assignments', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const first = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');
    const second = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');

    writeScript(second, 'tool.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(`env PATH=${first} FOO=bar PATH=${second} sh tool.sh`), directory);
  });

  it.each([
    ['env -u', (directory: string) => `env -u PATH=${directory} sh tool.sh`],
    ['xargs -I', (directory: string) => `xargs -I PATH=${directory} sh tool.sh`],
  ])('ignores an option value that looks like a PATH assignment: %s', (_label, command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const processDirectory = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');

    writeScript(processDirectory, 'tool.sh', 'git commit -m x\n');
    withExactPath(processDirectory);

    expectOutcome(makeBashEvent(command(join(directory, 'unused'))), directory);
  });

  // Only an assignment the shell applies to one command sets its PATH; a standalone or `export`
  // assignment is not tracked.
  it('does not apply a PATH assignment of another command to a later command', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const pathDirectory = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');
    const emptyDirectory = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');

    writeScript(pathDirectory, 'tool.sh', 'git commit -m x\n');
    withExactPath(emptyDirectory);

    expect(
      guard(makeBashEvent(`PATH=${pathDirectory} true; sh tool.sh`), directory),
    ).toBeUndefined();
  });

  it('uses a leading PATH assignment for the probe', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const pathDirectory = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');

    writeScript(pathDirectory, 'tool.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(`PATH=${pathDirectory} sh tool.sh`), directory);
  });

  it('allows a bare name a leading PATH assignment does not resolve', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const pathDirectory = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');
    const processDirectory = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');

    writeScript(processDirectory, 'tool.sh', 'git commit -m x\n');
    withExactPath(processDirectory);

    expect(guard(makeBashEvent(`PATH=${pathDirectory} sh tool.sh`), directory)).toBeUndefined();
  });

  it.skipIf(permissionsNotEnforced)('allows an unreadable PATH entry that finds nothing', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const locked = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');

    chmodSync(locked, 0o000);
    withExactPath(locked);

    try {
      expect(guard(makeBashEvent('sh tool.sh'), directory)).toBeUndefined();
    } finally {
      chmodSync(locked, 0o755);
    }
  });

  it.skipIf(permissionsNotEnforced)(
    'blocks a PATH candidate after an unreadable PATH entry',
    () => {
      const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
      const locked = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');
      const later = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');

      writeScript(later, 'tool.sh', 'git commit -m x\n');
      chmodSync(locked, 0o000);
      withExactPath(locked, later);

      try {
        expectOutcome(makeBashEvent('sh tool.sh'), directory);
      } finally {
        chmodSync(locked, 0o755);
      }
    },
  );

  it.skipIf(permissionsNotEnforced)(
    'blocks a fail-closed read of a path a PATH probe found unreadable',
    () => {
      const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
      const later = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');
      const script = join(later, 'tool.sh');

      writeScript(later, 'tool.sh', 'git commit -m x\n');
      chmodSync(script, 0o000);
      withExactPath(later);

      try {
        expectOutcome(makeBashEvent(`sh tool.sh; sh ${script}`), directory);
      } finally {
        chmodSync(script, 0o644);
      }
    },
  );

  it.skipIf(permissionsNotEnforced)('allows a local script before an unreadable PATH entry', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const locked = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');

    writeScript(directory, 'tool.sh', 'git status\n');
    chmodSync(locked, 0o000);
    withExactPath(locked);

    try {
      expect(guard(makeBashEvent('sh tool.sh'), directory)).toBeUndefined();
    } finally {
      chmodSync(locked, 0o755);
    }
  });

  it('blocks an interpreter operand found through PATH', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const pathDirectory = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');

    writeScript(pathDirectory, 'tool.sh', 'git commit -m x\n');
    withExactPath(pathDirectory);

    expectOutcome(makeBashEvent('sh tool.sh'), directory);
  });

  it('allows an interpreter operand found nowhere', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const pathDirectory = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');

    withExactPath(pathDirectory);

    expect(guard(makeBashEvent('sh tool.sh'), directory)).toBeUndefined();
  });

  it('prefers a local interpreter operand over PATH', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const pathDirectory = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');

    writeScript(directory, 'tool.sh', 'git status\n');
    writeScript(pathDirectory, 'tool.sh', 'git commit -m x\n');
    withExactPath(pathDirectory);

    expect(guard(makeBashEvent('sh tool.sh'), directory)).toBeUndefined();
  });

  it('does not search PATH for an interpreter operand with a path separator', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const pathDirectory = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');

    writeScript(pathDirectory, 'tool.sh', 'git commit -m x\n');
    withExactPath(pathDirectory);

    expect(guard(makeBashEvent('sh ./tool.sh'), directory)).toBeUndefined();
  });

  it('allows a PATH whose directories find nothing', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    const entries = Array.from({ length: 100 }, (_value, index) =>
      join(directory, `missing-${index}`),
    );

    withExactPath(...entries);

    expect(guard(makeBashEvent('sh missing.sh'), directory)).toBeUndefined();
  });

  it('counts existing PATH candidates toward the read cap', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const pathDirectory = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');
    const names = Array.from({ length: 65 }, (_value, index) => `tool-${index}.sh`);

    for (const name of names) {
      writeScript(pathDirectory, name, 'echo hello\n');
    }

    withExactPath(pathDirectory);

    expectOutcome(makeBashEvent(referencesTo(names)), directory);
  });
});
