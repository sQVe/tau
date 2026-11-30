import { describe, expect, it, onTestFinished } from 'vitest';

import { makeBashEvent } from '../../../tests/bashToolCallHarness.js';
import { temporaryDirectory } from '../../../tests/temporaryDirectoryHarness.js';
import { expectOutcome, guard, writeScript } from './fixtures/commitGuard.js';

describe('guardToolCall', () => {
  it.each([
    ['a quoted assignment', 'env -S "FOO=\'a b\' sh commit.sh"'],
    ['a plain string', "env -S 'sh commit.sh'"],
  ])('blocks code an env -S string names with %s', (_label, command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(command), directory);
  });

  it.each(['#!/usr/bin/env FOO=bar sh', '#!/usr/bin/env -S FOO=bar sh -e'])(
    'blocks a commit in a file whose env shebang names a shell: %s',
    (shebang) => {
      const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

      writeScript(directory, 'commit.sh', `${shebang}\ngit commit -m x\n`);

      expectOutcome(makeBashEvent('./commit.sh'), directory);
    },
  );

  it.each([
    ['env -S', "env -S 'git commit -m x'"],
    ['env -S with a script', "env -S 'sh commit.sh'"],
    ['env --split-string=', "env --split-string='git commit -m x'"],
    ['an abbreviated env --split', "env --split 'git commit -m x'"],
    ['an abbreviated env --split=', "env --split='git commit -m x'"],
  ])('blocks inline code after %s', (_label, command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent(command), directory);
  });

  it('allows a split string that does not create a commit', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expect(guard(makeBashEvent("env -S 'git status'"), directory)).toBeUndefined();
  });

  it('allows a file whose env split value repeats the split option', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'tool.js', '#!/usr/bin/env -S -S -S\ngit status\n');

    expect(guard(makeBashEvent('./tool.js'), directory)).toBeUndefined();
  });

  it.each([
    ['a direct env split value', `env -S '\${SHELL} -c "git commit -m x"'`],
    ['an env split value with a separate -c', `env -S '\${SHELL}' -c 'git commit -m x'`],
    ['a nested env split value', `sh -c 'env -S "\\\${SHELL} -c \\"git commit -m x\\""'`],
    ['an env split value after command', `command env -S '\${SHELL} -c "git commit -m x"'`],
    ['an env split value after sudo', `sudo env -S '\${SHELL} -c "git commit -m x"'`],
  ])('blocks a commit behind %s', (_label, command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expectOutcome(makeBashEvent(command), directory);
  });

  it.each([
    ['an env split value whose -c code is a variable', `env -S 'sh -c "\${CMD}"'`],
    ['an env split value whose shell mode is a variable', `env -S 'sh \${FLAG} "\${CMD}"'`],
    [
      'an env split value whose git subcommand is a variable',
      `env -S 'sh -c "git \${ACTION} -m x"'`,
    ],
    ['an env split value whose -c code is an escaped variable', `env -S 'sh -c "\\\${CMD}"'`],
  ])('blocks shell code that runs a variable behind %s', (_label, command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expectOutcome(makeBashEvent(command), directory);
  });

  it('blocks an env split value whose program depends on the environment even when its text looks safe', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expectOutcome(makeBashEvent(`env -S '\${SHELL} -c "git status"'`), directory);
  });

  it('blocks an env split value whose program follows an assignment and expands', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expectOutcome(makeBashEvent(`env -S 'FOO=bar' \${SHELL} -c 'echo hi'`), directory);
  });

  it('blocks a file whose env -S shebang is unreadable and whose words cannot be recovered', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(
      directory,
      'commit.sh',
      `#!/usr/bin/env -S \${SHELL} -c "git commit -m x\necho hello\n`,
    );

    expectOutcome(makeBashEvent('./commit.sh'), directory);
  });

  it('allows an env split value whose resolved program is not a shell', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expect(guard(makeBashEvent(`env -S 'node -e "$X"'`), directory)).toBeUndefined();
  });

  it.each([
    ['#!/usr/bin/env -u FOO sh', '#!/usr/bin/env -u FOO sh'],
    ['#!/usr/bin/env --chdir=/ sh', '#!/usr/bin/env --chdir=/ sh'],
  ])('blocks a commit in a file with an env option: %s', (_label, shebang) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', `${shebang}\ngit commit -m x\n`);

    expectOutcome(makeBashEvent('./commit.sh'), directory);
  });

  it('allows a commit in a file whose env option names another program', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'tool.js', '#!/usr/bin/env -u FOO node\ngit commit -m x\n');

    expect(guard(makeBashEvent('./tool.js'), directory)).toBeUndefined();
  });

  it.each([
    ['a short unset option', `#!/usr/bin/env -S -u FOO \${SHELL}`],
    ['a long unset option', `#!/usr/bin/env -S --unset FOO \${SHELL}`],
  ])(
    'blocks a commit in a file whose env -S %s precedes an expanded program',
    (_label, shebang) => {
      const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

      writeScript(directory, 'commit.sh', `${shebang}\ngit commit -m x\n`);

      expectOutcome(makeBashEvent('./commit.sh'), directory);
    },
  );

  it('blocks a commit in a file whose env -S shebang has a quoted assignment', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', "#!/usr/bin/env -S FOO='a b' sh\ngit commit -m x\n");

    expectOutcome(makeBashEvent('./commit.sh'), directory);
  });

  it('blocks a commit in a file whose env -S shebang quotes its interpreter', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(
      directory,
      'commit.sh',
      `#!/usr/bin/env -S "bash" -c "true $MSG"\ngit commit -m x\n`,
    );

    expectOutcome(makeBashEvent('./commit.sh'), directory);
  });

  it('blocks a commit in a file whose env -S shebang cannot be split', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', `#!/usr/bin/env -S "bash -c 'true'\ngit commit -m x\n`);

    expectOutcome(makeBashEvent('./commit.sh'), directory);
  });

  it('blocks a commit in a file whose env -S shebang expands its interpreter', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(
      directory,
      'commit.sh',
      `#!/usr/bin/env -S \${SHELL} -c 'git commit -m x'\necho hello\n`,
    );

    expectOutcome(makeBashEvent('./commit.sh'), directory);
  });

  it.each([
    { name: 'an assignment', word: 'FOO=bar' },
    { name: 'a no-value option', word: '-i' },
    { name: 'an empty word', word: "''" },
  ])(
    'blocks a commit in a file whose env -S shebang expands its interpreter after $name',
    ({ word }) => {
      const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

      writeScript(directory, 'commit.sh', `#!/usr/bin/env -S ${word} \${SHELL}\ngit commit -m x\n`);

      expectOutcome(makeBashEvent('./commit.sh'), directory);
    },
  );

  it('allows a commit in a file whose env shebang names another program', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'tool.js', '#!/usr/bin/env FOO=bar node\ngit commit -m x\n');

    expect(guard(makeBashEvent('./tool.js'), directory)).toBeUndefined();
  });

  it('blocks split-string code whose trailing words run a script', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expectOutcome(makeBashEvent('env -S sh commit.sh'), directory);
  });

  it('keeps the argument boundary of a quoted trailing word', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expect(
      guard(makeBashEvent("env -S git -c 'something commit' status"), directory),
    ).toBeUndefined();
  });

  it('allows split-string code whose trailing words do not create a commit', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expect(guard(makeBashEvent("env -S 'git status' -x"), directory)).toBeUndefined();
  });

  it.each(['#!/usr/bin/env -Ssh -e', '#!/usr/bin/env --split-string=sh'])(
    'blocks a commit in a file with an attached split string: %s',
    (shebang) => {
      const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

      writeScript(directory, 'commit.sh', `${shebang}\ngit commit -m x\n`);

      expectOutcome(makeBashEvent('./commit.sh'), directory);
    },
  );

  it('allows a file whose attached split string names another program', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'tool.js', '#!/usr/bin/env -Snode\ngit commit -m x\n');

    expect(guard(makeBashEvent('./tool.js'), directory)).toBeUndefined();
  });

  it('allows a non-shell file whose env -S value depends on the environment', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'tool.js', '#!/usr/bin/env -S node -e "$X"\ngit commit -m x\n');

    expect(guard(makeBashEvent('./tool.js'), directory)).toBeUndefined();
  });
});
