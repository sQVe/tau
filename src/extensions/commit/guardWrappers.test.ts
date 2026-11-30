import { describe, expect, it, onTestFinished } from 'vitest';

import { makeBashEvent } from '../../../tests/bashToolCallHarness.js';
import { temporaryDirectory } from '../../../tests/temporaryDirectoryHarness.js';
import { expectOutcome, guard, writeScript } from './fixtures/commitGuard.js';

describe('guardToolCall', () => {
  it.each([
    'GIT_DIR=.git git commit -m x',
    "eval 'git commit -m x'",
    'command git commit -m x',
    'env git commit -m x',
    'xargs git commit -m x',
    'bash --norc -c "git commit -m x"',
    'git -C /tmp/repo commit -m x',
    'git -c user.name=x commit -m x',
  ])('blocks invocations that a command-name check misses: %s', (command) => {
    expectOutcome(makeBashEvent(command));
  });

  it('blocks builtin eval', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expectOutcome(makeBashEvent('builtin eval "$CMD"'), directory);
  });

  it('blocks builtin source', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('builtin source commit.sh'), directory);
  });

  it.each([
    'command sh commit.sh',
    'env -u FOO sh commit.sh',
    'sudo -u me bash commit.sh',
    'nohup sh commit.sh',
    'timeout 5 sh commit.sh',
    'xargs sh commit.sh',
  ])('blocks a script file after a wrapper: %s', (command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(command), directory);
  });

  it('blocks a directly executed script after a wrapper option value', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', '#!/bin/sh\ngit commit -m x\n');

    expectOutcome(makeBashEvent('env -u FOO ./commit.sh'), directory);
  });

  it('blocks a directly executed script after a wrapper duration', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', '#!/bin/sh\ngit commit -m x\n');

    expectOutcome(makeBashEvent('timeout 5 ./commit.sh'), directory);
  });

  it('blocks a script named after a source option', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('source -- commit.sh'), directory);
  });

  it('blocks an option-like script named after a source option', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, '-file.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('source -- -file.sh'), directory);
  });

  it('blocks a script named before a source separator', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('source ./commit.sh --'), directory);
  });

  it('allows a clean script named before a source separator with later data', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');
    writeScript(directory, 'clean.sh', 'echo hi\n');

    expect(guard(makeBashEvent('source ./clean.sh -- ./commit.sh'), directory)).toBeUndefined();
  });

  it('blocks code piped to a dot with a device path', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expectOutcome(makeBashEvent("echo 'git commit -m x' | . /dev/stdin"), directory);
  });

  it.each([
    ['a dot', '. commit.sh'],
    ['source', 'source commit.sh'],
  ])('blocks a script named by %s', (_label, command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(command), directory);
  });

  it.each([
    ['a busybox applet', "cat <<'EOF' | busybox sh\ngit commit -m x\nEOF"],
    ['a busybox applet with its own heredoc', "busybox sh <<'EOF'\ngit commit -m x\nEOF"],
    ['a shell after find -exec', "find . -name x -exec sh -c 'git commit -m x' \\;"],
    [
      'a shell after find -exec with a redirect',
      "find . -exec 2>/dev/null sh -c 'git commit -m x' \\;",
    ],
  ])('blocks code for %s', (_label, command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expectOutcome(makeBashEvent(command), directory);
  });

  it('allows an -exec word that is data', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expect(guard(makeBashEvent("echo -exec sh 'echo; git commit'"), directory)).toBeUndefined();
  });

  it('allows a find command whose exec runs no shell', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expect(guard(makeBashEvent('find . -name x -exec echo {} \\;'), directory)).toBeUndefined();
  });

  it('blocks a script file the dot command names', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('. ./commit.sh'), directory);
  });

  it.each([
    ['flock lock -c', "flock lock -c 'sh commit.sh'"],
    ['flock --command', "flock --command 'sh commit.sh' lock"],
    ['flock --command=', "flock --command='sh commit.sh' lock"],
    ['flock -w 5 lock -c', "flock -w 5 lock -c 'sh commit.sh'"],
    ['flock lock -w 5 -c', "flock lock -w 5 -c 'sh commit.sh'"],
    ['flock lock -o -c', "flock lock -o -c 'sh commit.sh'"],
    ["flock -c'sh commit.sh' lock", "flock -c'sh commit.sh' lock"],
    ['flock -c repeated', "flock -c 'git status' -c 'sh commit.sh' lock"],
    ['flock --command then -c', "flock --command true -c 'sh commit.sh' lock"],
    ['flock -c repeated with a bare script', 'flock -c true -c ./commit.sh lock'],
    ['flock --command then -c with a bare script', 'flock --command true -c ./commit.sh lock'],
    ['flock lock -w 5 sh', 'flock lock -w 5 sh commit.sh'],
    ['flock lock sh -c', "flock lock sh -c 'git commit -m x'"],
    ['flock lock sh', 'flock lock sh commit.sh'],
  ])('blocks inline code after %s', (_label, command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(command), directory);
  });

  it('allows inline code after flock that does not create a commit', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expect(guard(makeBashEvent("flock lock -c 'git status'"), directory)).toBeUndefined();
  });

  it('allows an inline-code option that belongs to the wrapped shell', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expect(guard(makeBashEvent("flock lock sh -c 'git status'"), directory)).toBeUndefined();
  });

  it('reads a short option with its value attached as shell code', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expectOutcome(makeBashEvent("flock lock -c'git commit -m x'"), directory);
  });

  it('allows a trailing shell-code option with no value', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expect(guard(makeBashEvent('flock lock -c'), directory)).toBeUndefined();
  });

  it('allows a positional after shell code that flock never runs', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expect(
      guard(makeBashEvent("flock -c 'git status' lock ./commit.sh"), directory),
    ).toBeUndefined();
  });

  it('blocks shell code that runs a committing script file', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent("flock -c './commit.sh' lock"), directory);
  });

  it.each([
    ['xargs -e', 'xargs -e sh commit.sh'],
    ['xargs -i', 'xargs -i sh commit.sh'],
    ['xargs -l', 'xargs -l sh commit.sh'],
    ['xargs -I', 'xargs -I {} sh commit.sh'],
  ])('blocks a script file after %s', (_label, command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(command), directory);
  });

  it.each([
    ['busybox sh with a script', 'busybox sh commit.sh'],
    ['busybox hush with code', "busybox hush -c 'git commit -m x'"],
  ])('blocks a busybox applet that runs code: %s', (_label, command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(command), directory);
  });

  it.each([
    ['sudo -Eu', 'sudo -Eu root sh commit.sh'],
    ['sudo -Euname', 'sudo -Euname sh commit.sh'],
    ['xargs -tn', 'xargs -tn 2 sh commit.sh'],
    ['sudo -C', 'sudo -C 5 sh commit.sh'],
    ['sudo --command-timeout', 'sudo --command-timeout 5 sh commit.sh'],
  ])('blocks a script after a short-option cluster: %s', (_label, command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(command), directory);
  });

  it('allows a cluster whose value is not the command word', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expect(guard(makeBashEvent('sudo -Eu sh commit.sh'), directory)).toBeUndefined();
  });

  it('blocks a script after a positional that looks like an assignment', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'tool.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('flock FOO=bar sh tool.sh'), directory);
  });

  it.each([
    'setsid sh commit.sh',
    'taskset -c 0 sh commit.sh',
    'stdbuf -oL bash commit.sh',
    'flock lock sh commit.sh',
    'flock -w 5 lock sh commit.sh',
    'flock -E 3 lock sh commit.sh',
    'chrt -T 5 10 sh commit.sh',
    'flock --timeout 5 lock sh commit.sh',
    'flock --conflict-exit-code 3 lock sh commit.sh',
    'chrt --sched-runtime 5 10 sh commit.sh',
    'chrt --sched-period 5 10 sh commit.sh',
    'chrt --sched-deadline 5 10 sh commit.sh',
    'flock lock ionice -c 3 sh commit.sh',
    'flock lock taskset -c 0 sh commit.sh',
  ])('blocks a script file after another wrapper: %s', (command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(command), directory);
  });
});
