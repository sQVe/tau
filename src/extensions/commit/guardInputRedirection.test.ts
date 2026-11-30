import { describe, expect, it, onTestFinished } from 'vitest';

import { makeBashEvent } from '../../../tests/bashToolCallHarness.js';
import { temporaryDirectory } from '../../../tests/temporaryDirectoryHarness.js';
import { expectOutcome, guard, writeScript } from './fixtures/commitGuard.js';

describe('guardToolCall', () => {
  it('blocks a script file given on standard input', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('sh < commit.sh'), directory);
  });

  it('blocks a heredoc on the standard input of an unresolved mode word', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expectOutcome(makeBashEvent("sh $FLAG <<'EOF'\n$CMD\nEOF"), directory);
  });

  it('blocks a file redirect on the standard input of an unresolved mode word', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('sh $FLAG < commit.sh'), directory);
  });

  it('allows a mandatory script file with a committing redirect on its input', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, '$SCRIPT.sh', 'echo hi\n');
    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expect(guard(makeBashEvent('sh -- ./"$SCRIPT".sh < commit.sh'), directory)).toBeUndefined();
  });

  it('blocks a committing redirect on the standard input of an empty operand', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('sh -- $SCRIPT < commit.sh'), directory);
  });

  it('blocks an operator expansion that can be empty on the standard input', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(`sh -- \${UNSET:-} < commit.sh`), directory);
  });

  it('blocks a command substitution that can be empty on the standard input', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('sh -- $(true) < commit.sh'), directory);
  });

  it('blocks a committing redirect behind a brace expansion mode option', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('sh {$FLAG,a} < commit.sh'), directory);
  });

  it('allows a length expansion on the standard input of a file operand', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'data.sh', 'git commit -m x\n');

    expect(guard(makeBashEvent(`sh -- \${#SCRIPT} < data.sh`), directory)).toBeUndefined();
  });

  it('allows a positional suffix on the standard input of a file operand', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'data.sh', 'git commit -m x\n');

    expect(guard(makeBashEvent('sh -- $1suffix < data.sh'), directory)).toBeUndefined();
  });

  it('allows a guaranteed file after an empty-capable operand', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'harmless.sh', 'echo hi\n');
    writeScript(directory, 'data.sh', 'git commit -m x\n');

    expect(
      guard(makeBashEvent(`sh -- \${UNSET:+} harmless.sh < data.sh`), directory),
    ).toBeUndefined();
  });

  it('blocks a committing redirect after a nested expansion', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(`sh -- \${A:-\${B}} < commit.sh`), directory);
  });

  it('blocks an unresolved standard input file', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expectOutcome(makeBashEvent('sh < $FILE'), directory);
  });

  it('blocks an unresolved directory in a standard input file', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expectOutcome(makeBashEvent('sh < $DIR/commit.sh'), directory);
  });

  it('allows a literal dollar in a standard input path', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'dir$/data.sh', 'echo hi\n');

    expect(guard(makeBashEvent(`sh < 'dir$/data.sh'`), directory)).toBeUndefined();
  });

  it('blocks a committing script in a literal dollar path', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'dir$/commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(`sh < 'dir$/commit.sh'`), directory);
  });

  it('blocks a committing redirect after an unresolved option word', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('bash -$FLAG x < commit.sh'), directory);
  });

  it.each(['$?', '$#', '$0', `\${0}`, `\${?}`])(
    'allows a non-vanishing expansion on the standard input of a file operand: %s',
    (word) => {
      const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

      writeScript(directory, 'harmless.sh', 'echo hi\n');
      writeScript(directory, 'data.sh', 'git commit -m x\n');

      expect(
        guard(makeBashEvent(`sh -- ${word} harmless.sh < data.sh`), directory),
      ).toBeUndefined();
    },
  );

  it('allows a variable heredoc on the standard input of a sourced file', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expect(
      guard(makeBashEvent('source "$SCRIPT" <<\'EOF\'\n$CMD\nEOF'), directory),
    ).toBeUndefined();
  });

  it('blocks a script file that -s reads from standard input', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('sh -s < commit.sh'), directory);
  });

  it('blocks a script file read through a read-write redirection', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('sh <> commit.sh'), directory);
  });

  it('allows a script file read through a non-standard descriptor', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expect(guard(makeBashEvent('sh 3< commit.sh'), directory)).toBeUndefined();
  });

  it('allows an inline shell command whose input file holds a commit', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expect(guard(makeBashEvent("sh -c 'git status' < commit.sh"), directory)).toBeUndefined();
  });

  it('blocks a script file read through a descriptor with leading zeros', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('sh 00< commit.sh'), directory);
  });

  it('blocks a script file duplicated onto standard input', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('sh 3< commit.sh <&3'), directory);
  });

  it('allows a script file input replaced by a heredoc', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expect(guard(makeBashEvent('sh < commit.sh <<EOF\nbody\nEOF'), directory)).toBeUndefined();
  });

  it('blocks a variable in a heredoc that replaces a script file input', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'echo hello\n');

    expectOutcome(makeBashEvent("sh < commit.sh <<'EOF'\n$CMD\nEOF"), directory);
  });

  it('blocks a variable in the heredoc body a duplicate descriptor selects', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expectOutcome(makeBashEvent("sh 3<<'A' 4<<'B' 0<&3\n$CMD\nA\nbody\nB"), directory);
  });

  it('allows a variable in the heredoc body a duplicate descriptor does not select', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expect(
      guard(makeBashEvent("sh 3<<'A' 4<<'B' 0<&3\nbody\nA\n$CMD\nB"), directory),
    ).toBeUndefined();
  });

  it('blocks a script file fed through a duplicated stdin descriptor', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('sh 3< commit.sh 0>&3'), directory);
  });

  it('blocks a script file fed through a duplicated descriptor chain', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('sh 3< commit.sh 2>&3 <&2'), directory);
  });

  it('allows a script file fed to a non-stdin descriptor', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expect(guard(makeBashEvent('sh 3< commit.sh 2>&3'), directory)).toBeUndefined();
  });

  it('blocks a script file named after a redirection target digit', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'script.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('sh <2<script.sh'), directory);
  });

  it('blocks a file input after a heredoc with a descriptor', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('sh 3<<EOF < commit.sh\nbody\nEOF'), directory);
  });

  it('blocks a file input after a heredoc', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('sh <<EOF < commit.sh\nbody\nEOF'), directory);
  });

  it('blocks a here-string that runs a script file', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent("sh <<< './commit.sh'"), directory);
  });

  it('allows a here-string that does not create a commit', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expect(guard(makeBashEvent("sh <<< 'git status'"), directory)).toBeUndefined();
  });
});
