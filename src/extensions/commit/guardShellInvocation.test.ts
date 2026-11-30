import { describe, expect, it, onTestFinished } from 'vitest';

import { makeBashEvent } from '../../../tests/bashToolCallHarness.js';
import { temporaryDirectory } from '../../../tests/temporaryDirectoryHarness.js';
import { expectOutcome, guard, writeScript } from './fixtures/commitGuard.js';
import { maximumBraceDepth } from './shellMode.js';

describe('guardToolCall', () => {
  it.each([
    "sh -c 'git commit -m x'",
    "bash -c 'git commit -m x'",
    "sh -lc 'git commit -m x'",
    "bash -lc 'git commit -m x'",
    "bash -c   'git commit -m x'",
  ])('blocks shell commands that contain git commit: %s', (command) => {
    expectOutcome(makeBashEvent(command));
  });

  it.each(["sh -c 'git status'", "bash -c 'echo hello'"])(
    'allows shell commands without git commit: %s',
    (command) => {
      expect(guard(makeBashEvent(command))).toBeUndefined();
    },
  );

  it('allows a shell command that reads no script file', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expect(guard(makeBashEvent('sh -s'), directory)).toBeUndefined();
  });

  it.each([
    ['', "sh '{a,b}/commit.sh'"],
    [' with an argument', "sh '{a,b}/commit.sh' arg"],
    [' before --', "sh '{a,b}/commit.sh' --"],
  ])('blocks a literal brace directory that holds a committing script%s', (_suffix, command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, '{a,b}/commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(command), directory);
  });

  it('blocks a committing script after an unresolved mode word', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'script.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('sh $FLAG script.sh'), directory);
  });

  it('allows a harmless script after an unresolved mode word', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'script.sh', 'echo hi\n');

    expect(guard(makeBashEvent('sh $FLAG script.sh'), directory)).toBeUndefined();
  });

  it('blocks a script after an empty-capable operand', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('sh -- $UNSET commit.sh'), directory);
  });

  it('allows a harmless brace script with positional data after --', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, '{a,b}/clean.sh', 'echo hi\n');

    expect(guard(makeBashEvent("sh '{a,b}/clean.sh' -- '$CMD'"), directory)).toBeUndefined();
  });

  it('blocks a committing script behind a brace mode option', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('bash {-O,extglob} ./commit.sh'), directory);
  });

  it('blocks a brace file when a later inline option decides the mode', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, '{$FLAG,a}', 'git commit -m x\n');

    expectOutcome(makeBashEvent("sh '{$FLAG,a}' -c true"), directory);
  });

  it('blocks a brace file when a later stdin option decides the mode', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, '{$FLAG,a}', 'git commit -m x\n');

    expectOutcome(makeBashEvent("sh '{$FLAG,a}' -s"), directory);
  });

  it('allows a pid expansion before a script operand', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expect(guard(makeBashEvent('sh -- $$ commit.sh'), directory)).toBeUndefined();
  });

  it('allows a lone dollar brace alternative', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expect(guard(makeBashEvent('sh {$,a} "$DOC"'), directory)).toBeUndefined();
  });

  it('blocks a script after several vanishing operands', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('sh -- $A $B commit.sh'), directory);
  });

  it('blocks a nested brace alternative as inline code', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    // `{{-c},"$CMD"}` runs the literal file `{-c}`, not the code `$CMD`.
    expect(guard(makeBashEvent('bash {{-c},"$CMD"}'), directory)).toBeUndefined();
  });

  it('blocks a flat brace alternative as inline code', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expectOutcome(makeBashEvent('sh {-c,$CMD}'), directory);
  });

  it('blocks a flat quoted brace alternative as inline code', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expectOutcome(makeBashEvent('sh {-c,"$CMD"}'), directory);
  });

  it('allows a flat brace whose first alternative is not an option', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expect(guard(makeBashEvent('sh {a,$CMD} harmless.sh'), directory)).toBeUndefined();
  });

  it('allows a flat literal brace with a following script', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'committing.sh', 'git commit -m x\n');

    expect(guard(makeBashEvent('sh {a,b} committing.sh'), directory)).toBeUndefined();
  });

  it('allows a harmless script for a lone dash operand', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'script.sh', 'echo hi\n');
    writeScript(directory, 'data.sh', 'git commit -m x\n');

    expect(guard(makeBashEvent('sh - script.sh < data.sh'), directory)).toBeUndefined();
  });

  it('blocks a committing script for a lone dash operand', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('sh - commit.sh'), directory);
  });

  it('blocks a git subcommand behind a directory expansion', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expectOutcome(makeBashEvent(`bash -c 'git $X/commit'`), directory);
  });

  it('blocks a git subcommand after a clustered option value', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expectOutcome(makeBashEvent(`sh -c 'git -pC /repo $SUBCOMMIT'`), directory);
  });

  it.each([
    ['flat', 'sh {-o,extglob}'],
    ['nested', 'sh {{-o},extglob}'],
  ])('allows a committing value of a %s brace option', (_label, command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'extglob', 'git commit -m x\n');

    expect(guard(makeBashEvent(command), directory)).toBeUndefined();
  });

  it.each([
    ['flat', 'sh {-O,extglob,commit.sh}'],
    ['nested', 'sh {{-O,extglob},commit.sh}'],
  ])('blocks a script after a %s value-taking option', (_label, command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(command), directory);
  });

  it('blocks a committing script behind a flat option alternative', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'script.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('sh {-e,script.sh}'), directory);
  });

  it('blocks inline code after a stdin option', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expectOutcome(makeBashEvent(`bash -s -c 'git commit -m x'`), directory);
  });

  it('blocks inline code after a stdin cluster with a value', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expectOutcome(makeBashEvent(`bash -so pipefail -c 'git commit -m x'`), directory);
  });

  it('blocks a file after a stdin option is disabled by +s', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('bash -s +s commit.sh'), directory);
  });

  it('blocks a file after a clustered +s disables stdin mode', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'script.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('bash -s +es script.sh'), directory);
  });

  it('allows a positional argument after a stdin option and --', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expect(guard(makeBashEvent('bash -s -- commit.sh'), directory)).toBeUndefined();
  });

  it('blocks earlier candidates when a stdin option follows them', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'script.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('bash {$FLAG,script.sh} -s data.sh'), directory);
  });

  it('blocks code after a brace alternative beyond the depth cap', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    const levels = maximumBraceDepth + 1;
    const word = `${'{'.repeat(levels)}-c${',b}'.repeat(levels - 1)},$CMD}`;

    expectOutcome(makeBashEvent(`sh ${word}`), directory);
  });

  it('blocks a value-taking cluster before -c', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expectOutcome(makeBashEvent('bash -euo pipefail -c "$CMD"'), directory);
  });

  it('blocks code after an unresolved mode word and an option', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expectOutcome(makeBashEvent(`bash $MODE -x "$CMD"`), directory);
  });

  it('blocks a script after an expansion brace alternative', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('bash {$FLAG,./commit.sh}'), directory);
  });

  it('blocks a script after a vanishing positional operand', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('sh -- $9 commit.sh'), directory);
  });

  it.each([
    'bash -e commit.sh',
    'bash -o pipefail commit.sh',
    'bash --rcfile profile.sh commit.sh',
    'bash +O extglob commit.sh',
  ])('blocks a script file named after interpreter options: %s', (command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');
    writeScript(directory, 'profile.sh', 'echo hello\n');

    expectOutcome(makeBashEvent(command), directory);
  });

  it('allows a positional argument that names a commit file', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expect(guard(makeBashEvent('sh -s commit.sh'), directory)).toBeUndefined();
  });

  it('allows an inline shell command whose text names a commit file', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expect(guard(makeBashEvent("sh -c 'cat ./commit.sh'"), directory)).toBeUndefined();
  });

  it.each(["sh -c './commit.sh'", "sh -lc './commit.sh'"])(
    'blocks a directly executed script file in inline code: %s',
    (command) => {
      const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

      writeScript(directory, 'commit.sh', 'git commit -m x\n');

      expectOutcome(makeBashEvent(command), directory);
    },
  );

  it('allows an inline command that runs a script file without a commit', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'status.sh', 'git status\n');

    expect(guard(makeBashEvent("sh -c './status.sh'"), directory)).toBeUndefined();
  });

  it('allows inline code that does not create a commit', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expect(guard(makeBashEvent("sh -c 'git status'"), directory)).toBeUndefined();
  });

  it.each([
    ['bash -c --', "bash -c -- 'git commit -m x'", undefined],
    ['bash -c -x', "bash -c -x 'git commit -m x'", undefined],
    ['bash -c -- with a script', 'bash -c -- ./commit.sh', 'commit.sh'],
    ['bash -c -x with a script', 'bash -c -x ./commit.sh', 'commit.sh'],
    ['bash $MODE -- with a script', 'bash $MODE -- ./commit.sh', 'commit.sh'],
    ['bash $MODE -- with a bare script', 'bash $MODE -- commit.sh', 'commit.sh'],
  ])('blocks inline code after %s', (_label, command, fixture) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    if (fixture !== undefined) {
      writeScript(directory, fixture, 'git commit -m x\n');
    }

    expectOutcome(makeBashEvent(command), directory);
  });

  it('allows inline code after bash -c that does not create a commit', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expect(guard(makeBashEvent("bash -c 'git status'"), directory)).toBeUndefined();
  });

  it.each([
    ['sh -c attached', "sh -c'git commit -m x'"],
    ['bash -lc attached', "bash -lc'./commit.sh'"],
  ])('blocks inline code attached to a short option: %s', (_label, command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(command), directory);
  });

  it.each([
    ['sh -onoclobber', "sh -onoclobber -c 'git commit -m x'"],
    ['bash -Ocheckwinsize', "bash -Ocheckwinsize -c 'git commit -m x'"],
    ['bash -Onocasematch', "bash -Onocasematch -c './commit.sh'"],
  ])('blocks code after a shell option that ends in c: %s', (_label, command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(command), directory);
  });

  it('blocks attached multi-line code', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expectOutcome(makeBashEvent("bash -c'git commit -m x\necho done'"), directory);
  });

  it('blocks a script file after a disabled inline-code option', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expect(guard(makeBashEvent('bash +c commit.sh'), directory)).toBeUndefined();
  });

  it('blocks a script file after a disabled shell option', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('bash +s commit.sh'), directory);
  });

  it.each(['bash -onoclobber commit.sh', 'bash -Ocheckwinsize commit.sh'])(
    'blocks a script file after a shell option that ends in c: %s',
    (command) => {
      const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

      writeScript(directory, 'commit.sh', 'git commit -m x\n');

      expectOutcome(makeBashEvent(command), directory);
    },
  );

  it('allows code after a shell option that ends in c without a commit', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expectOutcome(makeBashEvent("bash -onoclobber -c 'git status'"), directory);
  });

  it('allows attached inline code that does not create a commit', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expect(guard(makeBashEvent("sh -c'git status'"), directory)).toBeUndefined();
  });

  it.each([
    ['fish', "echo 'git commit -m x' | fish"],
    ['csh', 'cat <<EOF | csh\ngit commit -m x\nEOF'],
    ['hush piped', "echo 'git commit -m x' | hush"],
    ['hush heredoc', 'cat <<EOF | hush\ngit commit -m x\nEOF'],
    ['msh piped', "echo 'git commit -m x' | msh"],
  ])('blocks piped code for %s', (_label, command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expectOutcome(makeBashEvent(command), directory);
  });

  it('allows piped data for hush that does not create a commit', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expect(guard(makeBashEvent('echo hi | hush'), directory)).toBeUndefined();
  });

  it('allows piped data that does not create a commit', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expect(guard(makeBashEvent('echo hi | fish'), directory)).toBeUndefined();
  });

  it.each([
    ['if then', 'if true; then sh commit.sh; fi'],
    ['negation', '! ./commit.sh'],
    ['while do', 'while true; do sh commit.sh; done'],
  ])('blocks a script after a shell keyword: %s', (_label, command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(command), directory);
  });

  it('allows keyword-like words that name data', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expect(guard(makeBashEvent('echo then sh commit.sh'), directory)).toBeUndefined();
  });

  it('blocks a directly executed script after an assignment word', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('FOO=1 ./commit.sh'), directory);
  });
});
