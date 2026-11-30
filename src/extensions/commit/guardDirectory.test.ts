import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { makeBashEvent } from '../../../tests/bashToolCallHarness.js';
import { temporaryDirectory } from '../../../tests/temporaryDirectoryHarness.js';
import { expectOutcome, guard, withEnvironment, writeScript } from './fixtures/commitGuard.js';

describe('guardToolCall', () => {
  it('blocks a script file in a directory a plain cd names', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'sub/commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('cd sub && sh commit.sh'), directory);
  });

  it.each([
    ['a -P option', 'cd -P sub && sh commit.sh'],
    ['a -- separator', 'cd -- sub && sh commit.sh'],
    ['an assignment prefix', 'FOO=bar cd sub && sh commit.sh'],
    ['a separate -e option', 'cd -e sub; sh commit.sh'],
    ['a clustered -e option', 'cd -eP sub; sh commit.sh'],
    ['mixed options', 'cd -P -L -e sub; sh commit.sh'],
    ['a clustered mixed option', 'cd -PLe sub; sh commit.sh'],
    ['a -P and -e pair', 'cd -P -e sub; sh commit.sh'],
    ['a -Pe cluster', 'cd -Pe sub; sh commit.sh'],
  ])('blocks a script file in a directory cd names with %s', (_label, command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'sub/commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(command), directory);
  });

  it.each([
    ['an interpreter operand', 'sh ~/commit.sh'],
    ['a direct execution', '~/commit.sh'],
  ])('blocks a script file under HOME named by %s', (_label, command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const home = temporaryDirectory(onTestFinished, 'tau-commit-guard-home-');

    writeScript(home, 'commit.sh', '#!/bin/sh\ngit commit -m x\n');
    vi.stubEnv('HOME', home);

    onTestFinished(() => {
      vi.unstubAllEnvs();
    });

    expectOutcome(makeBashEvent(command), directory);
  });

  it.each([
    ['a trailing --', 'cd sub --'],
    ['a trailing option', 'cd sub -P'],
  ])('keeps the directory when cd has an operand before %s', (_label, prefix) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');
    writeScript(directory, 'sub/commit.sh', 'echo hello\n');

    expectOutcome(makeBashEvent(`${prefix}; sh commit.sh`), directory);
  });

  it('keeps the directory when cd names an invalid option', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const home = temporaryDirectory(onTestFinished, 'tau-commit-guard-home-');

    writeScript(directory, 'commit.sh', `git commit -m x\n`);
    writeScript(home, 'commit.sh', 'echo hello\n');
    withEnvironment('HOME', home);

    expectOutcome(makeBashEvent('cd -p; sh commit.sh'), directory);
  });

  it('keeps the directory when cd names the previous directory', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', `git commit -m x\n`);

    expectOutcome(makeBashEvent('cd -; sh commit.sh'), directory);
  });

  it('keeps the working directory when HOME is empty', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', `git commit -m x\n`);
    withEnvironment('HOME', '');

    expectOutcome(makeBashEvent('cd; sh commit.sh'), directory);
  });

  it('resolves a tilde operand against a relative HOME', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'sub/commit.sh', 'git commit -m x\n');
    withEnvironment('HOME', 'sub');

    expectOutcome(makeBashEvent('sh ~/commit.sh'), directory);
  });

  it.each([
    ['a separate -e option', 'cd -e sub'],
    ['a clustered mixed option', 'cd -PLe sub'],
  ])('allows a harmless script in a directory cd names with %s', (_label, prefix) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');
    writeScript(directory, 'sub/commit.sh', 'echo hello\n');

    expect(guard(makeBashEvent(`${prefix}; sh commit.sh`), directory)).toBeUndefined();
  });

  it('keeps the working directory when HOME names no directory', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');
    withEnvironment('HOME', 'missing');

    expectOutcome(makeBashEvent('cd; sh commit.sh'), directory);
  });

  it('resolves a relative HOME against the working directory', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'sub/commit.sh', 'git commit -m x\n');
    withEnvironment('HOME', 'sub');

    expectOutcome(makeBashEvent('cd; sh commit.sh'), directory);
  });

  it('blocks a script file in the HOME directory a bare cd names', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const home = temporaryDirectory(onTestFinished, 'tau-commit-guard-home-');

    writeScript(home, 'commit.sh', 'git commit -m x\n');
    withEnvironment('HOME', home);

    expectOutcome(makeBashEvent('cd; sh commit.sh'), directory);
  });

  it('keeps the directory when cd names more than one operand', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');
    writeScript(directory, 'a/commit.sh', 'echo hello\n');

    expectOutcome(makeBashEvent('cd a extra; sh commit.sh'), directory);
  });

  it('resolves a script named by a script in the directory it runs in', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'sub/outer.sh', 'sh inner.sh\n');
    writeScript(directory, 'sub/inner.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('cd sub && sh outer.sh'), directory);
  });

  it('allows a parent script from a directory whose child does not commit', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'x/parent.sh', 'sh child.sh\n');
    writeScript(directory, 'a/child.sh', 'git status\n');
    writeScript(directory, 'b/child.sh', 'git commit -m x\n');

    expect(guard(makeBashEvent('cd a && sh ../x/parent.sh'), directory)).toBeUndefined();
  });

  it('blocks a parent script from a second directory whose child commits', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'x/parent.sh', 'sh child.sh\n');
    writeScript(directory, 'a/child.sh', 'git status\n');
    writeScript(directory, 'b/child.sh', 'git commit -m x\n');

    expectOutcome(
      makeBashEvent('cd a && sh ../x/parent.sh; cd ../b && sh ../x/parent.sh'),
      directory,
    );
  });

  it('blocks an outer script after a cd in a subshell', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');
    mkdirSync(join(directory, 'sub'), { recursive: true });

    expectOutcome(makeBashEvent('(cd sub); sh commit.sh'), directory);
  });

  it('blocks a script inside a subshell after cd', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'sub/commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('(cd sub && sh commit.sh)'), directory);
  });

  it('blocks an outer script after a failed cd', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('cd missing; sh commit.sh'), directory);
  });

  it('ignores a cd inside a substitution', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');
    writeScript(directory, 'sub/commit.sh', 'git status\n');

    expectOutcome(makeBashEvent('echo $(cd sub); sh commit.sh'), directory);
  });

  it('keeps the subshell directory after a substitution cd', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'a/commit.sh', 'git commit -m x\n');
    writeScript(directory, 'b/commit.sh', 'git status\n');

    expectOutcome(makeBashEvent('( cd a; echo $(cd b); sh commit.sh )'), directory);
  });

  it('blocks a script a substitution cds into', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'sub/commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('echo $(cd sub && sh commit.sh)'), directory);
  });

  it.each([
    ['a heredoc substitution', 'cd sub; cat <<EOF\n$(./commit.sh)\nEOF'],
    ['a heredoc backtick', 'cd sub; cat <<EOF\n`./commit.sh`\nEOF'],
    ['a nested heredoc substitution', 'cd sub; cat <<EOF\n$(echo $(./commit.sh))\nEOF'],
  ])('blocks a script named by %s after a cd', (_label, command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git status\n');
    writeScript(directory, 'sub/commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(command), directory);
  });

  it('blocks a heredoc on a cd command whose body runs a script from the starting directory', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');
    writeScript(directory, 'sub/commit.sh', 'git status\n');

    expectOutcome(makeBashEvent('cd sub <<EOF\n$(./commit.sh)\nEOF'), directory);
  });

  it('allows a heredoc on a cd command whose body runs a script only in the new directory', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git status\n');
    writeScript(directory, 'sub/commit.sh', 'git commit -m x\n');

    expect(guard(makeBashEvent('cd sub <<EOF\n$(./commit.sh)\nEOF'), directory)).toBeUndefined();
  });

  it('keeps a heredoc body with its owner when a later command follows it', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');
    writeScript(directory, 'sub/commit.sh', 'git status\n');

    expectOutcome(makeBashEvent('cd sub <<EOF\n$(./commit.sh)\nEOF\ntrue'), directory);
  });

  it('resolves a redirection-only heredoc after a cd in the new directory', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git status\n');
    writeScript(directory, 'sub/commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('cd sub; <<EOF\n$(./commit.sh)\nEOF'), directory);
  });

  it.each([
    ['if then cd', 'if true; then cd sub; sh commit.sh; fi'],
    ['while do cd', 'while true; do cd sub; sh commit.sh; done'],
  ])('resolves a keyword-prefixed cd: %s', (_label, command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'sub/commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(command), directory);
  });

  it('inspects inline code in its own command directory', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'sub/commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent("cd sub && sh -c './commit.sh'"), directory);
  });
});
