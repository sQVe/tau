import { chmodSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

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

const writeScriptChain = (directory: string, levels: number): void => {
  for (let index = 0; index < levels; index += 1) {
    const isLast = index === levels - 1;
    const body = isLast ? 'git status\n' : `sh chain-${index + 1}.sh\n`;

    writeScript(directory, `chain-${index}.sh`, body);
  }
};

const writeScriptFiles = (directory: string, count: number): string[] => {
  const names: string[] = [];

  for (let index = 0; index < count; index += 1) {
    const name = `file-${index}.sh`;

    writeScript(directory, name, 'echo hello\n');
    names.push(name);
  }

  return names;
};

describe('guardToolCall', () => {
  it('blocks a commit inside a script file the command names', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git -C . commit --allow-empty -m x\n');

    expectOutcome(makeBashEvent('sh commit.sh'), directory);
  });

  it('blocks a script file the interpreter names with a relative path', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git -C . commit --allow-empty -m x\n');

    expectOutcome(makeBashEvent('bash ./commit.sh'), directory);
  });

  it('allows a script file that does not create a commit', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'status.sh', 'git status\n');

    expect(guard(makeBashEvent('sh status.sh'), directory)).toBeUndefined();
  });

  it('allows a script file that does not exist', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const pathDirectory = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');

    withExactPath(pathDirectory);

    expect(guard(makeBashEvent('sh missing.sh'), directory)).toBeUndefined();
  });

  it.skipIf(permissionsNotEnforced)('blocks a script file it cannot read', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const path = writeScript(directory, 'locked.sh', 'git status\n');

    chmodSync(path, 0o000);

    expectOutcome(makeBashEvent('sh locked.sh'), directory);
  });

  it('blocks a script file that holds a NUL byte', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'binary.sh', '#!/bin/sh\ngit status\n\u0000\n');

    expectOutcome(makeBashEvent('sh binary.sh'), directory);
  });

  it('blocks a script file larger than the inspection limit', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'huge.sh', 'x'.repeat(1024 * 1024 + 1));

    expectOutcome(makeBashEvent('sh huge.sh'), directory);
  });

  it('allows an output target that holds a commit', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'script.sh', 'echo hello\n');
    writeScript(directory, 'build.log', 'git commit -m x\n');

    expect(guard(makeBashEvent('bash script.sh > build.log'), directory)).toBeUndefined();
  });

  it('blocks a directly executed script file without a shebang', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('./commit.sh'), directory);
  });

  it('blocks a variable command in a named shell file', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', '$CMD\n');

    expectOutcome(makeBashEvent('sh commit.sh'), directory);
  });

  it.each(['#!/usr/bin/env node', '#!/usr/bin/python3'])(
    'allows a directly executed file whose shebang is not a shell: %s',
    (shebang) => {
      const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

      writeScript(directory, 'tool.js', `${shebang}\ngit commit -m x\n`);

      expect(guard(makeBashEvent('./tool.js'), directory)).toBeUndefined();
    },
  );

  it('blocks a script file an interpreter runs whatever its shebang names', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'tool.js', '#!/usr/bin/env node\ngit commit -m x\n');

    expectOutcome(makeBashEvent('sh tool.js'), directory);
  });

  it.each(['#!/bin/sh', '#!/usr/bin/env bash', '#!/usr/bin/env -S bash'])(
    'blocks a directly executed script file whose shebang is a shell: %s',
    (shebang) => {
      const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

      writeScript(directory, 'commit.sh', `${shebang}\ngit commit -m x\n`);

      expectOutcome(makeBashEvent('./commit.sh'), directory);
    },
  );

  it.each([
    ['ELF', [0x7f, 0x45, 0x4c, 0x46]],
    ['Mach-O', [0xcf, 0xfa, 0xed, 0xfe]],
    ['fat Mach-O', [0xca, 0xfe, 0xba, 0xbe]],
  ])('allows a directly executed %s binary', (_label, magic) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const bytes = Buffer.from([...magic, 0x00, 0x00, 0x00, 0x00]);

    writeFileSync(join(directory, 'a.out'), bytes);

    expect(guard(makeBashEvent('./a.out'), directory)).toBeUndefined();
  });

  it('blocks a directly executed shell script with a NUL byte in its body', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', '#!/bin/sh\ngit status\n\u0000\n');

    expectOutcome(makeBashEvent('./commit.sh'), directory);
  });

  it('allows a directly executed binary file larger than the inspection limit', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const header = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x00]);
    const bytes = Buffer.concat([header, Buffer.alloc(1024 * 1024 + 1)]);

    writeFileSync(join(directory, 'big.bin'), bytes);

    expect(guard(makeBashEvent('./big.bin'), directory)).toBeUndefined();
  });

  it('blocks a directly executed script file larger than the inspection limit', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'huge.sh', `#!/bin/sh\n${'x'.repeat(1024 * 1024)}`);

    expectOutcome(makeBashEvent('./huge.sh'), directory);
  });

  it('allows a named path that is not a regular file', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'somedir/commit.sh', 'git commit -m x\n');

    expect(guard(makeBashEvent('sh somedir'), directory)).toBeUndefined();
  });

  it('allows a script file named only as a data argument', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'scripts/commit-like.sh', 'git commit -m x\n');

    expect(guard(makeBashEvent('git add scripts/commit-like.sh'), directory)).toBeUndefined();
  });

  it('blocks a script file that names another script file holding a commit', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'inner.sh', 'git commit -m x\n');
    writeScript(directory, 'outer.sh', 'sh inner.sh\n');

    expectOutcome(makeBashEvent('sh outer.sh'), directory);
  });

  it('allows a script file chain within the inspection budget', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScriptChain(directory, 8);

    expect(guard(makeBashEvent('sh chain-0.sh'), directory)).toBeUndefined();
  });

  it('blocks a script file chain deeper than the inspection budget', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScriptChain(directory, 9);

    expectOutcome(makeBashEvent('sh chain-0.sh'), directory);
  });

  it('allows a command that names 64 script files', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const names = writeScriptFiles(directory, 64);

    expect(guard(makeBashEvent(referencesTo(names)), directory)).toBeUndefined();
  });

  it('blocks a command that names 65 script files', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const names = writeScriptFiles(directory, 65);

    expectOutcome(makeBashEvent(referencesTo(names)), directory);
  });

  it('allows a missing script after the read cap is reached', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const pathDirectory = temporaryDirectory(onTestFinished, 'tau-commit-guard-path-');
    const names = writeScriptFiles(directory, 64);

    withExactPath(pathDirectory);

    expect(
      guard(makeBashEvent(`${referencesTo(names)}; sh missing.sh`), directory),
    ).toBeUndefined();
  });

  it('does not charge a native binary to the read budget', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const binary = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x00]);

    const names = Array.from({ length: 65 }, (_value, index) => {
      const name = `tool-${index}`;

      writeFileSync(join(directory, name), binary);

      return `./${name}`;
    });

    expect(guard(makeBashEvent(names.join('; ')), directory)).toBeUndefined();
  });

  it('reads a repeated script reference once', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
    const names = writeScriptFiles(directory, 64);
    const repeated = [...names, ...names.slice(0, 10)];

    expect(guard(makeBashEvent(referencesTo(repeated)), directory)).toBeUndefined();
  });

  it('blocks text that starts with MZ but is not a native binary', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'tool', 'MZ=1\ngit commit -m x\n');

    expectOutcome(makeBashEvent('./tool'), directory);
  });

  it.each([
    ['direct', '#!/bin/busybox'],
    ['env', '#!/usr/bin/env busybox'],
  ])('allows a commit in a file with a bare %s busybox shebang', (_label, shebang) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'tool.js', `${shebang}\ngit commit -m x\n`);

    expect(guard(makeBashEvent('./tool.js'), directory)).toBeUndefined();
  });

  it('allows a commit in a file whose busybox applet is not a shell', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'tool.js', '#!/usr/bin/env busybox cat\ngit commit -m x\n');

    expect(guard(makeBashEvent('./tool.js'), directory)).toBeUndefined();
  });

  it.each([
    ['fish', '#!/usr/bin/env fish'],
    ['csh', '#!/bin/csh'],
    ['busybox sh', '#!/bin/busybox sh'],
    ['env busybox sh', '#!/usr/bin/env busybox sh'],
    ['env -S busybox sh', '#!/usr/bin/env -S busybox sh'],
    ['busybox hush', '#!/bin/busybox hush'],
    ['tcsh', '#!/bin/tcsh'],
    ['yash', '#!/bin/yash'],
  ])('blocks a commit in a file with a %s shebang', (_label, shebang) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', `${shebang}\ngit commit -m x\n`);

    expectOutcome(makeBashEvent('./commit.sh'), directory);
  });

  it('allows a large directly executed file whose shebang is not a shell', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'tool.js', `#!/usr/bin/env node\n${'x'.repeat(1024 * 1024)}`);

    expect(guard(makeBashEvent('./tool.js'), directory)).toBeUndefined();
  });

  it('blocks a large directly executed file with no shebang', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'big.sh', `git commit -m x\n${'x'.repeat(1024 * 1024)}`);

    expectOutcome(makeBashEvent('./big.sh'), directory);
  });

  it('blocks a large file an interpreter runs', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'tool.js', `#!/usr/bin/env node\n${'x'.repeat(1024 * 1024)}`);

    expectOutcome(makeBashEvent('sh tool.js'), directory);
  });

  it('blocks a named path that is a symlink loop', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    symlinkSync('b', join(directory, 'a'));
    symlinkSync('a', join(directory, 'b'));

    expectOutcome(makeBashEvent('sh a'), directory);
  });

  it('allows a named path whose parent is a regular file', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'dir', 'not a directory\n');

    expect(guard(makeBashEvent('sh dir/file'), directory)).toBeUndefined();
  });

  it.skipIf(permissionsNotEnforced)(
    'blocks a named file whose stat fails with a permission error',
    () => {
      const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');
      const locked = join(directory, 'locked');

      writeScript(directory, 'locked/commit.sh', 'git commit -m x\n');
      chmodSync(locked, 0o000);

      try {
        expectOutcome(makeBashEvent('sh locked/commit.sh'), directory);
      } finally {
        chmodSync(locked, 0o755);
      }
    },
  );
});
