import type { ToolCallEvent } from '@earendil-works/pi-coding-agent';
import { describe, expect, it, onTestFinished } from 'vitest';

import { makeBashEvent } from '../../../tests/bashToolCallHarness.js';
import { temporaryDirectory } from '../../../tests/temporaryDirectoryHarness.js';
import { expectOutcome, guard, writeScript } from './fixtures/commitGuard.js';

interface ScriptsEvent {
  readonly event: ToolCallEvent;
  readonly directory: string;
}

const scriptsEvent = (command: string): ScriptsEvent => {
  const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

  writeScript(directory, 'commit.sh', 'git commit -m x\n');
  writeScript(directory, 'safe.sh', 'echo hi\n');
  writeScript(directory, 'half1.sh', 'git com');
  writeScript(directory, 'half2.sh', 'mit -m x');

  return { event: makeBashEvent(command), directory };
};

const guardScripts = (command: string) => {
  const { event, directory } = scriptsEvent(command);

  return guard(event, directory);
};

describe('guardToolCall', () => {
  it('blocks a script file that cat pipes into a shell', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('cat commit.sh | bash'), directory);
  });

  it('allows a script file without a commit that cat pipes into a shell', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'safe.sh', 'echo hi\n');

    expect(guard(makeBashEvent('cat safe.sh | bash'), directory)).toBeUndefined();
  });

  it.each([
    'cat commit.sh | sh -s',
    'cat < commit.sh | bash',
    'cat commit.sh | cat | bash',
    'cat commit.sh | tee log.txt | bash',
    'env cat commit.sh | bash',
    'cat commit.sh |& bash',
    '{ cat safe.sh; cat commit.sh; } | bash',
    'cat commit.sh | (bash)',
    'cat commit.sh | { echo hi; bash; }',
    'cat commit.sh | { (echo hi); bash; }',
    'cat commit.sh | (echo hi; (bash))',
    'cat commit.sh | if true; then bash; fi',
    'cat "$F" | bash',
    'cat <<EOF | bash\n$CMD\nEOF',
    'cat half1.sh half2.sh | bash',
    '{ cat half1.sh; cat half2.sh; } | bash',
    '{ cat half1.sh; (cat half2.sh); } | bash',
    "cat - commit.sh <<< '# comment' | bash",
  ])('blocks a pipeline that carries a commit into a shell: %s', (command) => {
    const { event, directory } = scriptsEvent(command);

    expectOutcome(event, directory);
  });

  it.each([
    'echo hi | bash',
    'ls | bash',
    'cat missing.sh | bash',
    'cat commit.sh | wc -l | bash',
    'cat commit.sh | bash safe.sh',
    "cat commit.sh | bash -c 'echo hi'",
    'cat commit.sh | bash < safe.sh',
    'cat commit.sh | { cat safe.sh | bash; }',
    'cat safe.sh | cat - - | bash',
    'cat half1.sh | bash',
    'cat half1.sh | bash; cat half2.sh | bash',
    '{ cat half1.sh; echo ment; cat half2.sh; } | bash',
  ])('allows a pipeline that carries no commit into a shell: %s', (command) => {
    expect(guardScripts(command)).toBeUndefined();
  });

  it('blocks a binary script file that cat pipes into a shell', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'binary.sh', '#!/bin/sh\ngit status\n\u0000\n');

    expectOutcome(makeBashEvent('cat binary.sh | bash'), directory);
  });

  it('blocks a piped stream larger than the inspection limit', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const half = 'x'.repeat(600 * 1024);

    writeScript(directory, 'first.sh', half);
    writeScript(directory, 'second.sh', half);

    expectOutcome(makeBashEvent('cat first.sh second.sh | bash'), directory);
  });

  it('returns a verdict for a long chain of repeated stdin operands', () => {
    const stages = Array.from({ length: 19 }, () => 'cat - -');
    const command = ['cat safe.sh', ...stages, 'bash'].join(' | ');

    expect(guardScripts(command)).toBeUndefined();
  });
});
