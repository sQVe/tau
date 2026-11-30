import { expect, it } from 'vitest';

import {
  blockedOutputReason,
  blocks,
  loggedClose,
  nohupClose,
} from '../../../tests/bashGuardCommands.js';
import {
  blockReason,
  decideDetachedOutput,
  unreadableOptionReason,
} from './detachedOutputDecision.js';

it.each<{ name: string; command: string; blocked: boolean }>([
  { name: 'a detached command that keeps stderr', command: 'cmd &', blocked: false },
  {
    name: 'a detached command with stderr to /dev/null',
    command: 'cmd 2>/dev/null &',
    blocked: true,
  },
  {
    name: 'a detached command with both streams to /dev/null',
    command: 'cmd &>/dev/null &',
    blocked: true,
  },
  {
    name: 'a detached command with stderr to a doubled-slash null device',
    command: 'cmd 2>/dev//null &',
    blocked: true,
  },
  {
    name: 'a detached command with stderr to a dotted null device',
    command: 'cmd 2>/dev/./null &',
    blocked: true,
  },
  {
    name: 'a detached command with stderr to a parent-segment null device',
    command: 'cmd 2>/dev/../dev/null &',
    blocked: true,
  },
  {
    name: 'a detached command with both streams to a doubled-slash null device',
    command: 'cmd &>/dev//null &',
    blocked: true,
  },
  {
    name: 'a foreground command that discards stderr',
    command: 'cmd >/dev/null 2>&1',
    blocked: false,
  },
  {
    name: 'a detached command that logs both streams',
    command: 'cmd > /tmp/x.log 2>&1 &',
    blocked: false,
  },
  {
    name: 'a nohup command that discards stderr',
    command: 'nohup cmd >/dev/null 2>&1 &',
    blocked: true,
  },
  { name: 'a detached append to /dev/null', command: 'cmd >>/dev/null 2>&1 &', blocked: true },
  {
    name: 'a detached command with an unnumbered ampersand to /dev/null',
    command: 'cmd >&/dev/null &',
    blocked: true,
  },
  {
    name: 'a detached script that closes its stderr descriptor',
    command: "sh -c 'printf hidden >&2; false 2>&-' >/dev/null 2>&1 &",
    blocked: true,
  },
  {
    name: 'a detached command that logs both streams through an unnumbered ampersand',
    command: 'cmd >& /tmp/x.log &',
    blocked: false,
  },
  {
    name: 'a detached command that closes its stderr descriptor',
    command: 'cmd 2>&- &',
    blocked: true,
  },
  {
    name: 'a detached command before another command',
    command: 'cmd 2>/dev/null & echo done',
    blocked: true,
  },
  {
    name: 'a detached command whose stderr is a read-only stdin redirection',
    command: 'cmd 2</dev/null &',
    blocked: true,
  },
  {
    name: 'stderr duplicated from an inherited descriptor',
    command: 'cmd 2>&3 3>/dev/null &',
    blocked: true,
  },
  {
    name: 'stderr duplicated from a descriptor discarded before the duplication',
    command: 'cmd 3>/dev/null 2>&3 &',
    blocked: true,
  },
  {
    name: 'a detached append of both streams to /dev/null',
    command: 'cmd &>>/dev/null &',
    blocked: true,
  },
  {
    name: 'a detached append of both streams to a log',
    command: 'cmd &>>/tmp/x.log &',
    blocked: false,
  },
  {
    name: 'a read-write redirection that discards stderr',
    command: 'cmd 2<>/dev/null &',
    blocked: true,
  },
  {
    name: 'a read-write redirection that writes a log',
    command: 'cmd 2<>/tmp/x.log &',
    blocked: false,
  },
  {
    name: 'a read-write redirection that writes a log in the working directory',
    command: 'cmd 2<>log &',
    blocked: false,
  },
  {
    name: 'a detached command whose stderr is a here-string',
    command: 'cmd 2<<<x &',
    blocked: true,
  },
  {
    name: 'a detached command whose read-only redirection overwrites a discarded stderr',
    command: 'cmd 2>/dev/null 2<log &',
    blocked: true,
  },
  {
    name: 'a detached command whose read-only redirection overwrites a closed stderr',
    command: 'cmd 2>&- 2<log &',
    blocked: true,
  },
  {
    name: 'a detached command whose stderr duplicates a read-only stdin redirection',
    command: 'cmd < script.sh 2<&0 &',
    blocked: true,
  },
  {
    name: 'a nohup command whose stderr is a read-only stdin redirection',
    command: 'nohup app 2<script.sh &',
    blocked: true,
  },
  {
    name: 'a command the parser cannot parse',
    command: "cmd 2>/dev/null 'unterminated",
    blocked: false,
  },
  {
    name: 'a top-level command that does not parse',
    command: "cmd 'unterminated 2>/dev/null &",
    blocked: false,
  },
])('decides $name', ({ command, blocked }) => {
  expect(blocks(command)).toBe(blocked);
});

it.each([
  'cmd 2>/dev/null 2<log &',
  'cmd 2>&- 2<log &',
  'cmd < script.sh 2<&0 &',
  'nohup app 2<script.sh &',
])('reports a hidden failure for %s', (command) => {
  const decision = decideDetachedOutput({ toolName: 'bash', command });

  expect(blockedOutputReason(decision)).toBe(blockReason);
});

it.each([
  'bash -Os f.sh',
  'bash -Os f.sh &',
  'bash -O x.sh y.sh',
  'bash -O extglob',
  'bash -O extglob f.sh &',
  "bash -Oc extglob 'cmd 2>/dev/null' &",
  'bash -O extglob < f.sh',
])('blocks a capital -O word as unreadable: %s', (command) => {
  const decision = decideDetachedOutput({ toolName: 'bash', command });

  expect(decision).toEqual({ block: true, reason: unreadableOptionReason });
});

it('blocks the past nohup close whose stderr went to /dev/null', () => {
  const decision = decideDetachedOutput({ toolName: 'bash', command: nohupClose });

  expect(decision?.block).toBe(true);
});

it('allows the logged setsid close whose inner command writes a log', () => {
  expect(decideDetachedOutput({ toolName: 'bash', command: loggedClose })).toBeUndefined();
});

it('ignores another tool name', () => {
  expect(decideDetachedOutput({ toolName: 'read', command: 'cmd 2>/dev/null &' })).toBeUndefined();
});

it('ignores a command that is not a string', () => {
  expect(decideDetachedOutput({ toolName: 'bash', command: undefined })).toBeUndefined();
});
