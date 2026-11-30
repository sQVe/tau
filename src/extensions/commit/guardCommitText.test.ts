import type { ToolCallEvent } from '@earendil-works/pi-coding-agent';
import { describe, expect, it, onTestFinished } from 'vitest';

import { makeBashEvent } from '../../../tests/bashToolCallHarness.js';
import { temporaryDirectory } from '../../../tests/temporaryDirectoryHarness.js';
import { expectOutcome, guard, writeScript } from './fixtures/commitGuard.js';

const makeReadEvent = (): ToolCallEvent => ({
  type: 'tool_call',
  toolCallId: 'tool-call-1',
  toolName: 'read',
  input: { path: 'README.md' },
});

const nest = (levels: number) => {
  let command = 'echo hello';

  for (let level = 0; level < levels; level += 1) {
    command = `bash -c '${command.replaceAll("'", "'\\''")}'`;
  }

  return command;
};

describe('guardToolCall', () => {
  it('returns undefined for non-bash tool calls', () => {
    expect(guard(makeReadEvent())).toBeUndefined();
  });

  it.each(['git status', 'git diff HEAD', 'git log --oneline', 'git add src/foo.ts'])(
    'allows bash commands that do not run git commit: %s',
    (command) => {
      expect(guard(makeBashEvent(command))).toBeUndefined();
    },
  );

  it('allows a case pattern that names git and commit', () => {
    expect(guard(makeBashEvent('case $x in git|commit) echo ok ;; esac'))).toBeUndefined();
  });

  it('blocks a commit that a case branch runs', () => {
    expectOutcome(makeBashEvent('case $x in a) git commit -m x ;; esac'));
  });

  it('returns a block result for a plain git commit bash command', () => {
    expectOutcome(makeBashEvent("git commit -m 'feat: add'"));
  });

  it.each([
    "git commit --amend -m 'fix: typo'",
    "git add . && git commit -m 'x'",
    "echo $(git commit -m 'x')",
    "(git commit -m 'x')",
    "git-commit -m 'feat: add'",
    'echo @(#foo); git commit',
  ])('blocks commands that create commits: %s', (command) => {
    expectOutcome(makeBashEvent(command));
  });

  it('allows a heredoc that mentions git commit followed by a shell name in a path', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expect(
      guard(
        makeBashEvent(
          "cat > notes.md <<'EOF'\nRun git commit through the tool.\nEOF\ngit add scripts/bash",
        ),
        directory,
      ),
    ).toBeUndefined();
  });

  it('allows a heredoc that mentions git commit followed by git add .', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    expect(
      guard(
        makeBashEvent("cat > notes.md <<'EOF'\nRun git commit through the tool.\nEOF\ngit add ."),
        directory,
      ),
    ).toBeUndefined();
  });

  it('allows an interpreter name used as a data argument', () => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'commit.sh', 'git commit -m x\n');

    expect(guard(makeBashEvent('printf sh commit.sh'), directory)).toBeUndefined();
  });

  it('does not block pipe-to-grep patterns mentioning commit', () => {
    expect(guard(makeBashEvent('git log | grep commit'))).toBeUndefined();
  });

  it.each([
    'git diff src/extensions/commit/guard.ts',
    'git add src/skills/commit/SKILL.md',
    'git log -- src/extensions/commit',
    'git checkout src/extensions/commit/tool.ts',
    'git status src/extensions/commit/',
  ])('does not block git commands whose paths contain commit: %s', (command) => {
    expect(guard(makeBashEvent(command))).toBeUndefined();
  });

  it.each([
    'git commit-tree $tree -p HEAD -m x',
    "git update-ref HEAD $(git commit-tree $tree -p HEAD -m 'feat: x')",
  ])('blocks plumbing commands that create commits: %s', (command) => {
    expectOutcome(makeBashEvent(command));
  });

  it.each(['g\\it c\\ommit -m x', 'git co""mmit -m x', "g''it commit -m x", 'git \\commit -m x'])(
    'blocks git commit with shell escapes or empty quotes: %s',
    (command) => {
      expectOutcome(makeBashEvent(command));
    },
  );

  it('blocks a commit split across a line continuation', () => {
    expectOutcome(makeBashEvent("git \\\n  commit -m 'feat: x'"));
  });

  it.each([
    'git status; git commit -m x',
    'git status\ngit commit -m x',
    'git diff | git commit -F -',
    'false || git commit -m x',
    '(cd repo && git commit -m x)',
    '{ git commit -m x; }',
    'env GIT_AUTHOR_NAME=x git commit -m x',
    'sudo -u me /usr/bin/git commit -m x',
    '2>/dev/null git commit -m x',
    'git &>/dev/null commit -m x',
    '"git" "commit" -m x',
    'echo "$(git commit -m x)"',
    'echo `git commit -m x`',
    `echo "\${x:-$(git commit -m x)}"`,
    'cat <(git commit -m x)',
    'git $(echo commit) -m x',
    'git commit -m "$(cat <<\'EOF\'\nfeat: add\nEOF\n)"',
    'cat <<EOF\n$(git commit -m x)\nEOF',
    "bash <<'EOF'\ngit commit -m x\nEOF",
    "echo 'git commit -m x' | sh",
    'bash -c "echo \\"\\$(git commit -m x)\\""',
    "git commit -m 'unterminated",
    'git -c alias.x=commit x -m y',
    'git -c Alias.x=commit x',
    'commit_alias=commit git --config-env=alias.x=commit_alias x --allow-empty -m y',
    'v=commit git --config-env=alias.x=v x',
    'v=commit git --config-env=Alias.x=v x',
    'v=commit git --config-env alias.x=v x',
    'git $(basename /tmp/commit) --allow-empty -m x',
    'git $(echo commit-tree) $tree -m x',
    "git rebase --exec='git commit --amend --no-edit' HEAD~1",
    "git -c alias.ci='commit -m y' ci",
    "git rebase -x 'git commit --amend --no-edit' HEAD~1",
    "git submodule foreach 'git commit -m y'",
  ])('blocks commit commands the shell executes: %s', (command) => {
    expectOutcome(makeBashEvent(command));
  });

  it.each([
    'sh -c "$CMD"',
    'sh -c "git $ACTION -m x"',
    'eval "$CMD"',
    'eval -- "$CMD"',
    'sh $FLAG "$CMD"',
    `sh -c '"$TOOL" file'`,
    'sh -c "$1"',
    'bash -c "$CMD"',
    'sh <<< "$CMD"',
    "sh <<'EOF'\n$CMD\nEOF",
    'sudo sh -c "$CMD"',
    `sh -c '{git,commit} -m x'`,
    `sh -c 'git --git-dir="$DIR" $ACTION -m x'`,
    `sh -c 'git --git-dir=$DIR log'`,
    `sh -c 'git -C$DIR log'`,
    `sh -c 'git --git-dir=$DIR/x log'`,
    `sh -c 'git -C$DIR/x log'`,
  ])('blocks shell code whose deciding word is a variable: %s', (command) => {
    expectOutcome(makeBashEvent(command));
  });

  it.each([
    'git for-each-ref --sort=-committerdate refs/heads',
    'commits="$(git log --oneline)"; echo "$commits"',
    "for c in $(git rev-list HEAD); do git show --format='### commit %H %s' $c; done",
    'for p in $(pgrep -u "$USER" -x zsh); do [ "$(readlink /proc/$p/cwd)" = "$PWD" ] && echo $p; done',
    'git log --grep=commit',
    'git log $(cat "$commits_file")',
    'git log `cat "$commits_file"`',
    'bash $(bash)',
  ])('allows git data and shell substitutions that do not commit: %s', (command) => {
    expect(guard(makeBashEvent(command))).toBeUndefined();
  });

  it.each([
    `sh -c 'echo "$HOME"'`,
    `env -S 'node -e "$X"'`,
    `sh -c '"$VENV/bin/python" x.py'`,
    `sh -c 'git log --grep "$X"'`,
    'source "$NVM_DIR/nvm.sh"',
    `eval 'echo "$HOME"'`,
    `sh -c 'x=$(git rev-parse HEAD); echo "$x"'`,
    `sh -c 'git -C "$DIR" log'`,
    `sh -c 'git --git-dir=/repo log'`,
    `sh -c 'git -C/repo log'`,
    `sh -c '"\${VENV}/bin/python" x.py'`,
    `sh -c '"\${VENV:-/opt/venv}/bin/python" x.py'`,
    'sh "$SCRIPT"',
    'sh -- "$SCRIPT"',
    'sh -- "$SCRIPT" "$ARG"',
    'sh -- "$CMD"',
    'sh $FLAG script.sh',
    'source -- "$SCRIPT"',
    `printf '%s\\n' 'sh -c "$CMD"'; sh -c true`,
    `printf '%s\\n' 'echo "$HOME"' | sh`,
    `source "$SCRIPT" '$ARG'`,
    `bash -c 'function run { echo hi; }; run'`,
  ])('allows shell code whose variable is data: %s', (command) => {
    const directory = temporaryDirectory(onTestFinished, 'tau-commit-guard-');

    writeScript(directory, 'script.sh', 'echo hi\n');

    expect(guard(makeBashEvent(command), directory)).toBeUndefined();
  });

  it.each([
    'gh pr create --title x --body "Use the commit tool, not git commit."',
    "echo 'git commit -m x'",
    'grep -rn "git commit" src',
    'git status # then git commit',
    'gh pr create --title x --body "$(cat <<\'EOF\'\nNever run git commit here.\nEOF\n)"',
    "python3 - <<'EOF'\nsource = source.replace('git commit', 'the commit tool')\nEOF",
    'cat <<EOF > notes.md\nRun git commit -m x later.\nEOF',
    'git add src/a.ts && gh pr create --title x --body "Use the commit tool, not git commit."',
  ])('allows commands that only mention git commit in data: %s', (command) => {
    expect(guard(makeBashEvent(command))).toBeUndefined();
  });

  it.each([
    '(cd x); git commit -m x',
    'a ) git commit -m x',
    '# note\ngit commit -m x',
    'echo a#b\ngit commit -m x',
    'echo a#b; git commit -m x',
    'git commit>out',
    'git commit&>/dev/null',
    'git>/dev/null commit',
    'git 2>&1 commit',
    'git\tcommit',
    'echo $(echo $((1 + 1)); git commit)',
    'echo "$(a (b) c; git commit)"',
    'bash -c "git commit -m $msg"',
    'bash -c "echo \\$(git commit)"',
    'bash -c "echo `git commit`"',
    'bash -c "a\\"; git commit"',
    'git commit <<< message',
    'git commit <<-EOF\n\tbody\n\tEOF',
    'cat <<EOF | sh\ngit commit -m x\nEOF',
    'cat <<`EOF`\n$(git commit)\n`EOF`',
    "bash -c $'git commit -m x'",
    "bash -c $'git\\x20commit -m x'",
    "git $'com\\x6dit' -m x",
    "$'g\\x69t' commit -m x",
    "echo $'\\U00110000'; git $'com\\x6dit' -m x",
    'echo "$\'$(git commit -m x)\'"',
    "cat <<EOF\n$'$(git commit -m x)'\nEOF",
    `echo "\${x:-$'$(git commit -m x)'}"`,
    'bash -c $"git commit -m x"',
    `git \${x} commit`,
    'git --config-env=alias.ab=NAME status',
    'git --config-env alias.ab=NAME status',
  ])('blocks parsed commands that run git commit: %s', (command) => {
    expectOutcome(makeBashEvent(command));
  });

  it.each([
    "echo $'git commit",
    'echo `git commit',
    "echo 'x'; git -C x commit '",
    'echo "x git commit',
    'echo $(echo "git commit" ',
    "echo <<; echo 'git commit'",
    'echo ${x git commit',
  ])('blocks unparseable input that mentions git commit: %s', (command) => {
    expectOutcome(makeBashEvent(command));
  });

  it.each(["echo $'abc", 'echo `abc', 'echo "abc', 'echo $(abc', "echo $'abc\\"])(
    'allows unparseable input without git commit: %s',
    (command) => {
      expect(guard(makeBashEvent(command))).toBeUndefined();
    },
  );

  it.each([
    'gh pr create --body "$(cat <<\'EOF\'\nDo not run `git commit` here.\nEOF\n)"',
    'gh pr create --body "$(cat <<"EOF"\nDo not run `git commit` here.\nEOF\n)"',
    'gh pr create --body "$(cat <<\\EOF\nDo not run `git commit` here.\nEOF\n)"',
    "cat <<'EOF' > notes.md\nDo not run `git commit` here.\nEOF",
    'git status\ncat <<E"O"F\n$(git commit)\nEOF',
    "cat <<$'EOF'\n$(git commit)\nEOF",
    'git log x--config-env=alias.ab=y',
    'git -c alias.commit=status status',
    'commit git status',
    'git -C x status',
    `echo \${x:-$'$(git commit)'}`,
  ])('allows data that only mentions git commit: %s', (command) => {
    expect(guard(makeBashEvent(command))).toBeUndefined();
  });

  it('allows ANSI-C quoted text without a commit', () => {
    expect(guard(makeBashEvent("echo $'a\\tb'"))).toBeUndefined();
  });

  it('blocks git commit in backticks inside an unquoted heredoc body', () => {
    const command = 'cat <<EOF\nRun `git commit` now.\nEOF';

    expectOutcome(makeBashEvent(command));
  });

  it('allows nesting up to the inspection budget and blocks deeper nesting', () => {
    expect(guard(makeBashEvent(nest(8)))).toBeUndefined();

    expectOutcome(makeBashEvent(nest(9)));
  });
});
