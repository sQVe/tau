import { expect, it } from 'vitest';

import { blockedOutputReason, blocks } from '../../../tests/bashGuardCommands.js';
import { blockReason, decideDetachedOutput } from './detachedOutputDecision.js';

it.each<{ name: string; command: string; blocked: boolean }>([
  {
    name: 'a detached pipeline whose middle element logs a stream it does not forward',
    command: 'cmd 2>&1 | true > /tmp/x.log | cat >/dev/null &',
    blocked: true,
  },
  {
    name: 'a detached pipeline whose middle element redirects stdout before a forwarding consumer',
    command: 'cmd 2>&1 | cat > /tmp/x.log | cat &',
    blocked: true,
  },
  {
    name: 'a detached pipeline whose middle element discards the merged stream',
    command: 'cmd 2>&1 | cat >/dev/null | cat &',
    blocked: true,
  },
  {
    name: 'a detached group whose middle pipeline element closes its stdout',
    command: '( cmd 2>&1 | cat >&- | cat ) 2>/tmp/outer.log &',
    blocked: true,
  },
  {
    name: 'a detached command after a group that restores stderr through an unnumbered ampersand',
    command: '{ exec 2>/dev/null; } >& /tmp/x.log; nohup app &',
    blocked: false,
  },
  {
    name: 'a detached pipeline whose first command discards stderr',
    command: 'cmd 2>/dev/null | cat &',
    blocked: true,
  },
  {
    name: 'a foreground pipeline that merges stderr into the pipe',
    command: 'printf example 2>/dev/null |& cat',
    blocked: false,
  },
  {
    name: 'a detached group whose command logs and whose group discards stderr',
    command: '( cmd > /tmp/x.log 2>&1 ) >/dev/null 2>&1 &',
    blocked: false,
  },
  {
    name: 'a detached group whose command does not log',
    command: '( herdr-app do space.close --confirmed ) >/dev/null 2>&1 &',
    blocked: true,
  },
  {
    name: 'a detached group whose own redirection logs',
    command: '( cmd ) > /tmp/x.log 2>&1 &',
    blocked: false,
  },
  {
    name: 'a detached group whose own redirection discards stderr',
    command: '( cmd ) >/dev/null 2>&1 &',
    blocked: true,
  },
  {
    name: 'a nested backgrounded group whose only real command logs',
    command: '( ( cmd > /tmp/x.log 2>&1 ) & ) >/dev/null 2>&1',
    blocked: false,
  },
  {
    name: 'a nested backgrounded group that inherits a discarded stderr',
    command: '( ( cmd ) & ) >/dev/null 2>&1',
    blocked: true,
  },
  {
    name: 'a backgrounded script that inherits a discarded stderr',
    command: "( sh -c 'cmd' & ) >/dev/null 2>&1",
    blocked: true,
  },
  {
    name: 'a detached |& pipeline that merges stderr into the pipe',
    command: 'cmd 2>/dev/null |& cat &',
    blocked: false,
  },
  {
    name: 'a detached pipeline that merges stderr into a consumer discarding it',
    command: 'cmd 2>&1 | cat >/dev/null &',
    blocked: true,
  },
  {
    name: 'a detached |& pipeline whose consumer discards the merged stream',
    command: 'cmd 2>&1 |& cat >/dev/null &',
    blocked: true,
  },
  {
    name: 'a detached pipeline that merges stderr into a consumer logging it',
    command: 'cmd 2>&1 | cat > /tmp/x.log &',
    blocked: false,
  },
  {
    name: 'a detached pipeline whose consumer redirects stderr after the merge',
    command: 'cmd 2>&1 | cat 2>/dev/null &',
    blocked: true,
  },
  {
    name: 'a detached pipeline whose group redirect wins over the pipe target',
    command: '( cmd 2>&1 ) >/dev/null | cat &',
    blocked: true,
  },
  {
    name: 'a detached group whose first command discards stderr and a later one logs',
    command:
      '( herdr-app do space.close --confirmed 2>/dev/null; echo done > /tmp/x.log 2>&1 ) >/dev/null 2>&1 &',
    blocked: true,
  },
  {
    name: 'a detached group whose last command inherits the discard',
    command:
      '( herdr-app do space.close --confirmed > /tmp/x.log 2>&1; sleep 1 ) >/dev/null 2>&1 &',
    blocked: true,
  },
  {
    name: 'a detached group whose last command logs',
    command: '( close; true > /tmp/x.log 2>&1 ) >/dev/null 2>&1 &',
    blocked: false,
  },
  {
    name: 'a detached command backgrounded inside a foreground group',
    command: '( cmd 2>/dev/null & )',
    blocked: true,
  },
  {
    name: 'a nested group whose outer redirection keeps stderr visible',
    command: '( ( cmd 1>&2 ) ) 2>&1 1>/dev/null &',
    blocked: false,
  },
  {
    name: 'a nested group whose inner redirection discards stderr and whose outer logs',
    command: '{ { cmd & } 2>/dev/null; } 2>/tmp/x.log',
    blocked: true,
  },
  {
    name: 'a nested group whose inner redirection logs and whose outer discards stderr',
    command: '{ { cmd & } 2>/tmp/x.log; } 2>/dev/null',
    blocked: false,
  },
  {
    name: 'a paren group whose inner redirection discards stderr and whose outer logs',
    command: '( { cmd & } 2>/dev/null ) 2>/tmp/x.log',
    blocked: true,
  },
  {
    name: 'a detached pipeline broken across a newline whose first command discards stderr',
    command: 'nohup cmd 2>/dev/null |\n  cat &',
    blocked: true,
  },
  {
    name: 'a foreground command before a substitution with an inner background command',
    command: 'printf example 2>/dev/null; printf "%s" "$(true &)"',
    blocked: false,
  },
  {
    name: 'a detached and-list broken across a newline whose first command discards stderr',
    command: 'nohup cmd 2>/dev/null &&\n  other &',
    blocked: true,
  },
  {
    name: 'a detached or-list broken across a newline whose first command discards stderr',
    command: 'nohup cmd 2>/dev/null ||\n  other &',
    blocked: true,
  },
  {
    name: 'a foreground and-list broken across a newline',
    command: 'cmd 2>/dev/null &&\n  other',
    blocked: false,
  },
  {
    name: 'a detached and-list before a backgrounded brace compound',
    command: 'a 2>/dev/null && { b; } &',
    blocked: true,
  },
  {
    name: 'a backgrounded brace compound before an and-list',
    command: '{ b 2>/dev/null; } && c &',
    blocked: true,
  },
  {
    name: 'a detached and-list after a separator before a brace compound',
    command: 'a; b 2>/dev/null && { c; } &',
    blocked: true,
  },
  {
    name: 'a negated compound that discards stderr',
    command: '! { cmd 2>/dev/null; } &',
    blocked: true,
  },
  {
    name: 'a timed compound that discards stderr',
    command: 'time { cmd 2>/dev/null; } &',
    blocked: true,
  },
  {
    name: 'a compound whose member is named like an Object property',
    command: 'if true; then :; constructor; touch x 2>/dev/null; fi &',
    blocked: true,
  },
  {
    name: 'a backgrounded brace compound with a redirection after its closer',
    command: '{ herdr-app do space.close --confirmed & } >/dev/null 2>&1',
    blocked: true,
  },
  {
    name: 'a backgrounded if compound with a redirection after its closer',
    command: 'if true; then herdr-app do space.close --confirmed & fi >/dev/null 2>&1',
    blocked: true,
  },
  {
    name: 'a backgrounded case inside a group that discards stderr',
    command: '( case x in a) herdr-app do space.close --confirmed ;; esac ) 2>/dev/null &',
    blocked: true,
  },
])('decides $name', ({ command, blocked }) => {
  expect(blocks(command)).toBe(blocked);
});

it.each(['constructor', 'toString', '__proto__'])(
  'treats the %s command name as an ordinary command',
  (name) => {
    expect(() => decideDetachedOutput({ toolName: 'bash', command: `${name} -x &` })).not.toThrow();

    expect(blocks(`${name} -x &`)).toBe(false);
    expect(blocks(`${name} 2>/dev/null &`)).toBe(true);
  },
);

it('blocks a group whose read-opened stderr member hides a failure', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: '{ cmd 2<log; cmd > /tmp/x.log 2>&1; } &',
  });

  expect(blockedOutputReason(decision)).toBe(blockReason);
});

it('blocks a group whose here-string stderr member hides a failure', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: '{ cmd 2<<<x; cmd > /tmp/x.log 2>&1; } &',
  });

  expect(blockedOutputReason(decision)).toBe(blockReason);
});
