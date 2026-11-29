import { expect, it } from 'vitest';

import {
  blockedOutputReason,
  blocks,
  loggedClose,
  nestedBackgroundedScript,
  nestedScript,
} from '../../../tests/bashGuardCommands.js';
import {
  blockReason,
  decideDetachedOutput,
  scriptFileReason,
  unreadableStdinReason,
} from './detachedOutputDecision.js';

it.each<{ name: string; command: string; blocked: boolean }>([
  {
    name: 'a backgrounded shell whose --stdin word reads its script from a redirected file',
    command: 'bash --stdin < script.sh &',
    blocked: true,
  },
  {
    name: 'a foreground shell whose --stdin word reads the terminal instead of the file operand',
    command: 'bash --stdin script.sh',
    blocked: false,
  },
  {
    name: 'a backgrounded shell that reads its script from a here-string',
    command: `bash <<< 'nohup app 2>/dev/null' &`,
    blocked: true,
  },
  {
    name: 'a backgrounded shell that reads its script from a redirected file',
    command: 'bash < script.sh &',
    blocked: true,
  },
  {
    name: 'a backgrounded shell that reads its script through a zero-padded stdin descriptor',
    command: `bash 00<<< 'nohup app 2>/dev/null' &`,
    blocked: true,
  },
  {
    name: 'a backgrounded shell that reads its script file through a zero-padded descriptor',
    command: 'bash 00< script.sh &',
    blocked: true,
  },
  {
    name: 'a backgrounded shell whose last here-string is the script',
    command: `bash <<< true <<< 'nohup app 2>/dev/null' &`,
    blocked: true,
  },
  {
    name: 'a backgrounded shell whose last here-string hides nothing',
    command: `bash <<< 'nohup app 2>/dev/null' <<< true &`,
    blocked: false,
  },
  {
    name: 'a backgrounded shell that reads its script from the null device',
    command: 'bash < /dev/null &',
    blocked: false,
  },
  {
    name: 'a backgrounded shell whose heredoc feeds another descriptor',
    command: "bash 3<<'EOF' &\nnohup app 2>/dev/null\nEOF",
    blocked: false,
  },
  {
    name: 'a piped shell that only redirects another descriptor',
    command: "printf 'x' | bash 3</dev/null &",
    blocked: true,
  },
  {
    name: 'a backgrounded shell whose stdin duplicates a write-only script file',
    command: 'bash 1>script.sh 0<&1 &',
    blocked: true,
  },
  {
    name: 'a backgrounded shell whose stdin duplicates its own heredoc descriptor',
    command: "bash 3<<'EOF' 0<&3 &\ntrue\nEOF",
    blocked: false,
  },
  {
    name: 'a backgrounded shell whose heredoc descriptor copy hides a failure',
    command: "bash 3<<'EOF' 0<&3 &\nnohup app 2>/dev/null\nEOF",
    blocked: true,
  },
  {
    name: 'a backgrounded shell whose stdin duplicates its own null device output',
    command: 'bash 1>/dev/null 0<&1 &',
    blocked: false,
  },
  {
    name: 'a nested shell in a group that feeds its stdin from a script file',
    command: `printf 'x' | { { bash; } < script.sh; } </dev/null &`,
    blocked: true,
  },
  {
    name: 'a nested shell in a group whose here-string script discards stderr',
    command: `printf 'x' | { { bash; } <<< 'nohup app 2>/dev/null'; } </dev/null &`,
    blocked: true,
  },
  {
    name: 'a nested shell in a group whose here-string script hides nothing',
    command: `printf 'x' | { { bash; } <<< true; } </dev/null &`,
    blocked: false,
  },
  {
    name: 'a nested shell in a group that closes its stdin',
    command: `printf 'x' | { { bash; } <&-; } </dev/null &`,
    blocked: false,
  },
  {
    name: 'a nested shell that reads its script from a here-string',
    command: `bash <<< 'bash &'`,
    blocked: false,
  },
  {
    name: 'a nested shell script that keeps the stdin a parent exec set',
    command: `exec 0<script.sh; bash -c 'bash &'`,
    blocked: true,
  },
  {
    name: 'a detached shell that runs a script file it cannot inspect',
    command: 'bash script.sh &',
    blocked: true,
  },
  {
    name: 'a foreground shell that runs a script file it cannot inspect',
    command: 'bash script.sh',
    blocked: true,
  },
  {
    name: 'a nested foreground shell that runs a script file it cannot inspect',
    command: "bash -c 'bash script.sh'",
    blocked: true,
  },
  {
    name: 'a foreground shell script file whose output goes to a log',
    command: 'bash script.sh > /tmp/x.log 2>&1',
    blocked: true,
  },
  {
    name: 'a detached shell whose heredoc is not the script because a file operand wins',
    command: "bash script.sh <<'EOF' &\nnohup app > /tmp/x.log 2>&1\nEOF",
    blocked: true,
  },
  {
    name: 'a backgrounded shell that reads its script from a heredoc',
    command: "bash <<'EOF' &\nnohup app 2>/dev/null\nEOF",
    blocked: true,
  },
  {
    name: 'a backgrounded shell whose heredoc script logs its stderr',
    command: "bash <<'EOF' &\nnohup app > /tmp/x.log 2>&1\nEOF",
    blocked: false,
  },
  {
    name: 'a detached shell script with no inner redirect',
    command: "sh -c 'cmd' >/dev/null 2>&1 &",
    blocked: true,
  },
  {
    name: 'a detached shell script whose last command logs',
    command: "bash -c 'sleep 1; cmd > /tmp/x.log 2>&1' >/dev/null 2>&1 &",
    blocked: false,
  },
  {
    name: 'a detached setsid script whose inner command writes a log',
    command: loggedClose,
    blocked: false,
  },
  {
    name: 'a shell discarding inner stderr',
    command: `sh -c 'sh -c "printf hidden >&2; exit 17" 2>/dev/null' &`,
    blocked: true,
  },
  {
    name: 'a shell with a later inner discard',
    command: `sh -c 'true; cmd 2>/dev/null' &`,
    blocked: true,
  },
  {
    name: 'a shell cluster whose script logs',
    command: `nohup bash -lc 'cmd > /tmp/x.log 2>&1' >/dev/null 2>&1 &`,
    blocked: false,
  },
  {
    name: 'a shell script whose logging command is followed by a silent one',
    command: `setsid sh -c 'cmd > /tmp/x.log 2>&1; true' >/dev/null 2>&1 &`,
    blocked: true,
  },
  {
    name: 'a shell script whose last command inherits the discarded stderr',
    command: `sh -c 'echo start > /tmp/x.log 2>&1; cmd' >/dev/null 2>&1 &`,
    blocked: true,
  },
  {
    name: 'a shell script whose inner group discards stderr',
    command: `sh -c '( cmd ) 2>/dev/null' &`,
    blocked: true,
  },
  {
    name: 'a shell script whose inner group logs stderr',
    command: `sh -c '( cmd ) > /tmp/x.log 2>&1' >/dev/null 2>&1 &`,
    blocked: false,
  },
  {
    name: 'a shell script whose nested script discards stderr',
    command: `sh -c 'sh -c "cmd 2>/dev/null"' &`,
    blocked: true,
  },
  {
    name: 'a heredoc body command before a background unit',
    command: 'cat <<EOF\n$(touch x 2>/dev/null)\nEOF\nother &',
    blocked: false,
  },
  {
    name: 'a heredoc body that follows a continued line',
    command: 'cat <<EOF &&\ncmd 2>/dev/null &\nEOF\necho done',
    blocked: false,
  },
  {
    name: 'a heredoc body command inside a backtick before a background unit',
    command: 'echo `cat <<EOF\n$(touch x 2>/dev/null)\nEOF` &',
    blocked: true,
  },
  {
    name: 'a heredoc body command inside a command substitution before a background unit',
    command: 'echo $(cat <<EOF\n$(touch x 2>/dev/null)\nEOF\n) &',
    blocked: true,
  },
  {
    name: 'a detached command whose argument mentions a shell',
    command: "echo sh -c 'cmd 2>/dev/null' &",
    blocked: false,
  },
  {
    name: 'a detached ksh script that discards stderr',
    command: "ksh -c 'cmd 2>/dev/null' &",
    blocked: true,
  },
  {
    name: 'a detached script at a path',
    command: "/bin/sh -c 'cmd 2>/dev/null' &",
    blocked: true,
  },
  {
    name: 'a detached script whose inner command closes stderr',
    command: `sh -c 'cmd 2>&-' > /tmp/x.log 2>&1 &`,
    blocked: true,
  },
  {
    name: 'a detached script the parser cannot parse',
    command: `sh -c "echo 'unterminated" > /tmp/x.log 2>&1 &`,
    blocked: true,
  },
  {
    name: 'a heredoc body command read after its owner is backgrounded',
    command: 'cat <<EOF &\n$(grep x 2>/dev/null)\nEOF',
    blocked: true,
  },
  {
    name: 'a foreground script that detaches a discarded command',
    command: "bash -c 'cmd 2>/dev/null &'",
    blocked: true,
  },
  {
    name: 'a foreground script that detaches a command under the outer discard',
    command: "bash -c 'cmd &' 2>/dev/null",
    blocked: true,
  },
  {
    name: 'a foreground script that detaches a visible command',
    command: "bash -c 'cmd &'",
    blocked: false,
  },
  {
    name: 'a foreground script that detaches a command that logs',
    command: "bash -c 'cmd > /tmp/x.log 2>&1 &'",
    blocked: false,
  },
  {
    name: 'a foreground script chain at the depth budget',
    command: nestedScript(5),
    blocked: false,
  },
  {
    name: 'a foreground script chain deeper than the depth budget',
    command: nestedScript(6),
    blocked: true,
  },
  {
    name: 'a nested script that does not parse',
    command: "bash -c 'cmd \"unterminated'",
    blocked: false,
  },
  {
    name: 'a backgrounded shell that reads its script from a group heredoc',
    command: "{ bash; } <<'EOF' &\nnohup app 2>/dev/null\nEOF",
    blocked: true,
  },
  {
    name: 'a backgrounded shell whose group heredoc script hides nothing',
    command: "{ bash; } <<'EOF' &\ntrue\nEOF",
    blocked: false,
  },
  {
    name: 'a backgrounded subshell that reads its script from a group heredoc',
    command: "( bash ) <<'EOF' &\nnohup app 2>/dev/null\nEOF",
    blocked: true,
  },
  {
    name: 'a backgrounded subshell whose group heredoc script hides nothing',
    command: "( bash ) <<'EOF' &\ntrue\nEOF",
    blocked: false,
  },
  {
    name: 'a backgrounded shell that reads an unquoted group heredoc script',
    command: '{ bash; } <<EOF &\nnohup app 2>/dev/null\nEOF',
    blocked: true,
  },
  {
    name: 'a backgrounded shell whose unquoted group heredoc script hides nothing',
    command: '{ bash; } <<EOF &\ntrue\nEOF',
    blocked: false,
  },
  {
    name: 'a backgrounded shell that reads a tab-stripped group heredoc script',
    command: '{ bash; } <<-EOF &\n\tnohup app 2>/dev/null\n\tEOF',
    blocked: true,
  },
  {
    name: 'a backgrounded shell whose tab-stripped group heredoc script hides nothing',
    command: '{ bash; } <<-EOF &\n\ttrue\n\tEOF',
    blocked: false,
  },
  {
    name: 'a piped shell that reads its script from a heredoc',
    command: "printf 'x' | bash <<EOF &\nnohup app 2>/dev/null\nEOF",
    blocked: true,
  },
  {
    name: 'a piped shell whose heredoc script hides nothing',
    command: "printf 'x' | bash <<EOF &\ntrue\nEOF",
    blocked: false,
  },
  {
    name: 'a backgrounded shell whose group heredoc feeds another descriptor',
    command: '{ bash; } 3<<EOF &\nnohup app 2>/dev/null\nEOF',
    blocked: false,
  },
  {
    name: 'a backgrounded shell whose group here-string feeds another descriptor',
    command: "{ bash; } 3<<< 'nohup app 2>/dev/null' &",
    blocked: false,
  },
  {
    name: 'a backgrounded shell whose group heredoc is followed by the null device',
    command: '{ bash; } <<EOF </dev/null &\nnohup app 2>/dev/null\nEOF',
    blocked: false,
  },
  {
    name: 'a backgrounded shell whose group heredoc follows the null device',
    command: '{ bash; } </dev/null <<EOF &\nnohup app 2>/dev/null\nEOF',
    blocked: true,
  },
  {
    name: 'a backgrounded group whose last shell reads a hidden heredoc script',
    command: '{ cat; bash; } <<EOF &\nnohup app 2>/dev/null\nEOF',
    blocked: true,
  },
  {
    name: 'a backgrounded group whose only member is not a shell',
    command: '{ true; } <<EOF &\nnohup app 2>/dev/null\nEOF',
    blocked: false,
  },
  {
    name: 'a backgrounded redirection-only command whose heredoc cannot fail',
    command: '2>/dev/null <<EOF &\nnohup app 2>/dev/null\nEOF',
    blocked: false,
  },
  {
    name: 'a backgrounded redirection-only command whose here-string cannot fail',
    command: "2>/dev/null <<< 'nohup app 2>/dev/null' &",
    blocked: false,
  },
])('decides $name', ({ command, blocked }) => {
  expect(blocks(command)).toBe(blocked);
});

it.each<{ name: string; command: string; reason: string }>([
  {
    name: 'a heredoc body reached through a descriptor copy',
    command: "bash 3<<'EOF' 0<&3 &\nnohup app 2>/dev/null\nEOF",
    reason: blockReason,
  },
  {
    name: 'a write-only script file reached through a descriptor copy',
    command: 'bash 1>script.sh 0<&1 &',
    reason: scriptFileReason,
  },
  {
    name: 'a piped shell that only redirects another descriptor',
    command: "printf 'x' | bash 3</dev/null &",
    reason: unreadableStdinReason,
  },
  {
    name: 'a shell whose --stdin word makes the file operand a positional argument',
    command: 'bash --stdin script.sh >/dev/null 2>&1 &',
    reason: blockReason,
  },
  {
    name: 'a group heredoc script that hides a failure',
    command: "{ bash; } <<'EOF' &\nnohup app 2>/dev/null\nEOF",
    reason: blockReason,
  },
  {
    name: 'a group heredoc that a later script file overrides',
    command: '{ bash; } <<EOF <script.sh &\nnohup app 2>/dev/null\nEOF',
    reason: scriptFileReason,
  },
  {
    name: 'a group that reads a script file',
    command: '{ bash; } <script.sh &',
    reason: scriptFileReason,
  },
  {
    name: 'a piped group whose heredoc script hides a failure',
    command: "printf 'x' | { bash; } <<EOF &\nnohup app 2>/dev/null\nEOF",
    reason: unreadableStdinReason,
  },
  {
    name: 'a piped group whose heredoc script hides nothing',
    command: "printf 'x' | { bash; } <<EOF &\ntrue\nEOF",
    reason: unreadableStdinReason,
  },
])('names the reason for $name', ({ command, reason }) => {
  const decision = decideDetachedOutput({ toolName: 'bash', command });

  expect(blockedOutputReason(decision)).toBe(reason);
});

it('counts the enclosing script depth for a backgrounded script', () => {
  expect(blocks(nestedBackgroundedScript(2, 3))).toBe(true);
  expect(blocks(nestedBackgroundedScript(1, 2))).toBe(false);
});

it('reports the depth budget as unverifiable instead of claiming a detached process', () => {
  const decision = decideDetachedOutput({ toolName: 'bash', command: nestedScript(6) });

  expect(decision?.block).toBe(true);
  expect(decision?.reason).toContain('nests scripts deeper than the guard can inspect');
});

it('names a script file a group feeds to a nested shell', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: `printf 'x' | { { bash; } < script.sh; } </dev/null &`,
  });

  expect(blockedOutputReason(decision)).toBe(scriptFileReason);
});

it('names a detached discard inside a here-string script', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: `printf 'x' | { { bash; } <<< 'nohup app 2>/dev/null'; } </dev/null &`,
  });

  expect(blockedOutputReason(decision)).toBe(blockReason);
});

it('names a script file the guard cannot inspect', () => {
  const decision = decideDetachedOutput({ toolName: 'bash', command: 'bash script.sh &' });

  expect(decision?.block).toBe(true);
  expect(decision?.reason).toContain('runs a shell script file that the guard cannot inspect');
});

it('names a script the guard cannot read from a duplicated stdin descriptor', () => {
  const decision = decideDetachedOutput({ toolName: 'bash', command: 'bash 0<&3 &' });

  expect(blockedOutputReason(decision)).toBe(unreadableStdinReason);
});

it('names an unreadable standard input when a heredoc has no body', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: 'bash <<EOF\n$(bash <<INNER)\nEOF',
  });

  expect(blockedOutputReason(decision)).toBe(unreadableStdinReason);
});

it('names an unreadable standard input when a pipeline feeds a shell', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: `printf 'cmd 2>/dev/null' | bash &`,
  });

  expect(blockedOutputReason(decision)).toBe(unreadableStdinReason);
});

it('names an unreadable standard input for a shell later in a piped brace group', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: `printf 'nohup app 2>/dev/null' | { cat; bash; } &`,
  });

  expect(blockedOutputReason(decision)).toBe(unreadableStdinReason);
});

it('names an unreadable standard input for a shell later in a piped subshell', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: `printf 'nohup app 2>/dev/null' | ( cat; bash ) &`,
  });

  expect(blockedOutputReason(decision)).toBe(unreadableStdinReason);
});

it('allows a group whose shell writes into a pipeline', () => {
  expect(decideDetachedOutput({ toolName: 'bash', command: '{ bash; } | cat &' })).toBeUndefined();
});

it('keeps the stdin redirection of a shell in a piped group', () => {
  expect(
    decideDetachedOutput({
      toolName: 'bash',
      command: `printf 'nohup app 2>/dev/null' | { cat; bash </dev/null; } &`,
    }),
  ).toBeUndefined();
});

it('allows a piped group that redirects its own stdin', () => {
  expect(
    decideDetachedOutput({
      toolName: 'bash',
      command: `printf 'x' | { cat; bash; } </dev/null &`,
    }),
  ).toBeUndefined();
});

it('blocks a piped group whose own stdin is a script file', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: `printf 'x' | { cat; bash; } < script.sh &`,
  });

  expect(blockedOutputReason(decision)).toBe(unreadableStdinReason);
});

it('blocks a piped group whose own stdin is an unresolved duplicate', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: `printf 'x' | { cat; bash; } 0<&3 &`,
  });

  expect(blockedOutputReason(decision)).toBe(unreadableStdinReason);
});

it('blocks a piped group whose own stdin is a here-string', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: `printf 'x' | { cat; bash; } <<< 'nohup app 2>/dev/null' &`,
  });

  expect(blockedOutputReason(decision)).toBe(unreadableStdinReason);
});

it('allows a piped group whose own stdin is a closed descriptor', () => {
  expect(
    decideDetachedOutput({
      toolName: 'bash',
      command: `printf 'x' | { cat; bash; } <&- &`,
    }),
  ).toBeUndefined();
});

it('allows a piped group whose zero-padded stdin descriptor names the null device', () => {
  expect(
    decideDetachedOutput({
      toolName: 'bash',
      command: `printf 'x' | { cat; bash; } 00</dev/null &`,
    }),
  ).toBeUndefined();
});

it('blocks a piped group whose last stdin redirection names a script file', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: `printf 'x' | { cat; bash; } </dev/null < script.sh &`,
  });

  expect(blockedOutputReason(decision)).toBe(unreadableStdinReason);
});

it('allows a shell whose stdin duplicates a closed descriptor', () => {
  expect(decideDetachedOutput({ toolName: 'bash', command: 'bash <&- &' })).toBeUndefined();
});

it('allows a shell whose stdin duplicates the null device', () => {
  expect(
    decideDetachedOutput({ toolName: 'bash', command: 'bash 3</dev/null 0<&3 &' }),
  ).toBeUndefined();
});

it('names a script file a duplicated stdin descriptor resolves to', () => {
  const decision = decideDetachedOutput({ toolName: 'bash', command: 'bash 3<script.sh 0<&3 &' });

  expect(blockedOutputReason(decision)).toBe(scriptFileReason);
});

it('reads a numeric file operand as a script file instead of a heredoc slot', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: "bash 3<<'EOF' 0<3 &\nnohup app 2>/dev/null\nEOF",
  });

  expect(blockedOutputReason(decision)).toBe(scriptFileReason);
});

it('fails closed when the command nests deeper than the parser inspects', () => {
  const depth = 101;
  const script = 'nohup app 2>/dev/null';
  const command = `${'echo $('.repeat(depth)}${script}${')'.repeat(depth)} &`;
  const decision = decideDetachedOutput({ toolName: 'bash', command });

  expect(decision?.block).toBe(true);
  expect(decision?.reason).toContain('nests scripts deeper than the guard can inspect');
});

it('names an unreadable nested script instead of the depth budget', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: `bash -c "env -S '\${SHELL} -c make'" &`,
  });

  expect(decision?.block).toBe(true);
  expect(decision?.reason).toContain('depends on the environment');
  expect(decision?.reason).not.toContain('nests scripts deeper');
});

it('names an unparseable script instead of claiming a detached discard', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: `sh -c "echo 'unterminated" > /tmp/x.log 2>&1 &`,
  });

  expect(decision?.block).toBe(true);
  expect(decision?.reason).toContain('cannot parse');
});

it('reports a hidden failure after an unverifiable script chain', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: `${nestedScript(6)}; nohup app >/dev/null 2>&1 &`,
  });

  expect(decision?.block).toBe(true);
  expect(decision?.reason).toContain('detaches a process');
});
