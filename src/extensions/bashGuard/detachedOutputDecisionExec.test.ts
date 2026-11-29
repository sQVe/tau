import { expect, it } from 'vitest';

import { blockedOutputReason, blocks } from '../../../tests/bashGuardCommands.js';
import {
  blockReason,
  decideDetachedOutput,
  scriptFileReason,
  unreadableStdinReason,
} from './detachedOutputDecision.js';

it.each<{ name: string; command: string; blocked: boolean }>([
  {
    name: 'an exec inside a brace group after the group redirection',
    command: '{ exec 2>/dev/null; cmd & } 2>/tmp/x.log',
    blocked: true,
  },
  {
    name: 'an exec inside a brace group before the group discards stderr',
    command: '{ exec 2>/tmp/x.log; cmd & } 2>/dev/null',
    blocked: false,
  },
  {
    name: 'an exec inside an if after the group redirection',
    command: 'if true; then exec 2>/dev/null; cmd & fi 2>/tmp/x.log',
    blocked: true,
  },
  {
    name: 'an exec inside a while after the group redirection',
    command: 'while true; do exec 2>/dev/null; cmd & done 2>/tmp/x.log',
    blocked: true,
  },
  {
    name: 'a brace group exec that reaches a later detached command',
    command: '{ exec 2>/dev/null; }; cmd &',
    blocked: true,
  },
  {
    name: 'an exec inside a subshell after the group redirection',
    command: '( exec 2>/dev/null; cmd & ) 2>/tmp/x.log',
    blocked: true,
  },
  {
    name: 'a nested brace exec after the enclosing group redirection',
    command: '{ { exec 2>/dev/null; }; cmd & } 2>/tmp/x.log',
    blocked: true,
  },
  {
    name: 'a nested brace exec in a subshell after the group redirection',
    command: '( { exec 2>/dev/null; }; cmd & ) 2>/tmp/x.log',
    blocked: true,
  },
  {
    name: 'a nested brace exec before the enclosing group discards stderr',
    command: '{ { exec 2>/tmp/x.log; }; cmd & } 2>/dev/null',
    blocked: false,
  },
  {
    name: 'a detached command after an exec that discards stderr',
    command: 'exec 2>/dev/null; nohup herdr-app do space.close --confirmed &',
    blocked: true,
  },
  {
    name: 'a detached command after an exec that logs stderr',
    command: 'exec 2>/tmp/x.log; cmd &',
    blocked: false,
  },
  {
    name: 'a detached command after an exec that discards stderr inside a group',
    command: '( exec 2>/dev/null; cmd & )',
    blocked: true,
  },
  {
    name: 'a detached command after a discarded exec in another group',
    command: '( exec 2>/dev/null ); cmd &',
    blocked: false,
  },
  {
    name: 'a detached command after an exec in an enclosing brace group',
    command: 'exec 2>/dev/null; { cmd & }',
    blocked: true,
  },
  {
    name: 'a detached command after an exec a closed brace group keeps in the current shell',
    command: '{ exec 2>/dev/null; }; nohup app &',
    blocked: true,
  },
  {
    name: 'a detached command after an exec a closed paren group keeps in a subshell',
    command: '( exec 2>/dev/null; ); nohup app &',
    blocked: false,
  },
  {
    name: 'a detached command after an exec a brace group follows with a log redirection',
    command: '{ exec 2>/dev/null; } 2>/tmp/x.log; nohup app &',
    blocked: false,
  },
  {
    name: 'a detached command after an exec a brace group follows with a stdout redirection',
    command: '{ exec 2>/dev/null; } >/tmp/out; nohup app &',
    blocked: true,
  },
  {
    name: 'a detached command after an exec in an enclosing paren group',
    command: 'exec 2>/dev/null; ( cmd & )',
    blocked: true,
  },
  {
    name: 'a detached command after an exec that a group redirection overrides',
    command: 'exec 2>/dev/null; ( cmd & ) 2>/tmp/x.log',
    blocked: false,
  },
  {
    name: 'a detached command after an exec in a command substitution',
    command: 'printf "%s" "$(exec 2>/dev/null)"; nohup app &',
    blocked: false,
  },
  {
    name: 'a detached command after an exec in a heredoc body',
    command: 'cat <<EOF\n$(exec 2>/dev/null)\nEOF\nnohup app &',
    blocked: false,
  },
  {
    name: 'a detached command after an exec in a sibling substitution',
    command: 'printf "%s" "$(exec 2>/dev/null)"; printf "%s" "$(cmd &)"',
    blocked: false,
  },
  {
    name: 'a detached command in a substitution after a parent exec',
    command: 'exec 2>/dev/null; printf "%s" "$(cmd &)"',
    blocked: true,
  },
  {
    name: 'a detached command after a backgrounded exec that discards stderr',
    command: 'exec 2>/dev/null &\nnohup app &',
    blocked: false,
  },
  {
    name: 'a detached command after an env exec that discards stderr',
    command: 'env exec 2>/dev/null; cmd &',
    blocked: false,
  },
  {
    name: 'a detached command after a sudo exec that discards stderr',
    command: 'sudo exec 2>/dev/null; cmd &',
    blocked: false,
  },
  {
    name: 'a detached command after a builtin exec that discards stderr',
    command: 'builtin exec 2>/dev/null; cmd &',
    blocked: true,
  },
  {
    name: 'a detached command after a command-qualified exec that discards stderr',
    command: 'command exec 2>/dev/null; cmd &',
    blocked: true,
  },
  {
    name: 'a detached command after a command lookup of exec',
    command: 'command -v exec 2>/dev/null; cmd &',
    blocked: false,
  },
  {
    name: 'a foreground exec in a backgrounded brace compound',
    command: '{ exec 2>/dev/null; cmd & } &',
    blocked: true,
  },
  {
    name: 'a foreground exec before a foreground command in a backgrounded brace compound',
    command: '{ exec 2>/dev/null; cmd; } &',
    blocked: true,
  },
  {
    name: 'an exec in a pipeline element',
    command: 'exec 2>/dev/null | cat; cmd &',
    blocked: false,
  },
  {
    name: 'a redirection-only exec whose file redirection can fail',
    command: 'exec 2>/dev/null >/nope/x &',
    blocked: true,
  },
  {
    name: 'a redirection-only exec that only discards stderr',
    command: 'exec 2>/dev/null &',
    blocked: false,
  },
  {
    name: 'a redirection-only command whose file redirection can fail',
    command: '2>/dev/null >/nope/x &',
    blocked: true,
  },
  {
    name: 'a detached shell after an exec that feeds its stdin from a script file',
    command: 'exec 0<script.sh; bash &',
    blocked: true,
  },
  {
    name: 'a detached shell whose stdin duplicates a script file an exec opened',
    command: 'exec 3<script.sh; bash 0<&3 &',
    blocked: true,
  },
  {
    name: 'a detached shell in a pipeline after an exec that feeds its stdin',
    command: 'exec 0<script.sh; bash | cat &',
    blocked: true,
  },
  {
    name: 'a detached shell in a group after an exec that feeds its stdin',
    command: 'exec 0<script.sh; { bash; } &',
    blocked: true,
  },
  {
    name: 'a detached shell after an exec that closes the stdin an earlier exec set',
    command: 'exec 0<script.sh; exec <&-; bash &',
    blocked: false,
  },
  {
    name: 'a detached shell whose stdin duplicates a heredoc descriptor an exec also set',
    command: "exec 3</dev/null; bash 3<<'EOF' 0<&3 &\nnohup app 2>/dev/null\nEOF",
    blocked: true,
  },
  {
    name: 'a detached shell whose stdin an exec feeds from a hidden heredoc',
    command: 'exec 0<<EOF\nnohup app 2>/dev/null\nEOF\nbash &',
    blocked: true,
  },
  {
    name: 'a detached shell whose stdin an exec feeds from a heredoc that hides nothing',
    command: 'exec 0<<EOF\ntrue\nEOF\nbash &',
    blocked: false,
  },
  {
    name: 'a detached shell after a group heredoc that restores the script file its exec set',
    command: '{ exec 0<script.sh; } <<EOF; bash &\ntrue\nEOF',
    blocked: false,
  },
])('decides $name', ({ command, blocked }) => {
  expect(blocks(command)).toBe(blocked);
});

it('names the hidden failure of a heredoc reached through a descriptor copy after an exec', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: "exec 3</dev/null; bash 3<<'EOF' 0<&3 &\nnohup app 2>/dev/null\nEOF",
  });

  expect(blockedOutputReason(decision)).toBe(blockReason);
});

it('names the hidden failure of a shell an exec feeds from a heredoc', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: 'exec 0<<EOF\nnohup app 2>/dev/null\nEOF\nbash &',
  });

  expect(blockedOutputReason(decision)).toBe(blockReason);
});

it('names a script file a detached shell reads through an exec', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: 'exec 0<script.sh; bash &',
  });

  expect(blockedOutputReason(decision)).toBe(scriptFileReason);
});

it('names a script file a detached shell duplicates from an exec descriptor', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: 'exec 3<script.sh; bash 0<&3 &',
  });

  expect(blockedOutputReason(decision)).toBe(scriptFileReason);
});

it('names a script file a detached shell reads in a pipeline after an exec', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: 'exec 0<script.sh; bash | cat &',
  });

  expect(blockedOutputReason(decision)).toBe(scriptFileReason);
});

it('names a script file a detached shell reads in a group after an exec', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: 'exec 0<script.sh; { bash; } &',
  });

  expect(blockedOutputReason(decision)).toBe(scriptFileReason);
});

it('names an unreadable standard input when a pipeline feeds a shell after an exec', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: 'exec 0<script.sh; cat | bash &',
  });

  expect(blockedOutputReason(decision)).toBe(unreadableStdinReason);
});
