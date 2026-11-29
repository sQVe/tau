import { describe, expect, it } from 'vitest';

import {
  commandStart,
  commandWords,
  detachesProcess,
  runsRedirectionsOnlyExec,
} from './wrapperAnalysis.js';

describe('detachesProcess', () => {
  it('reads a setsid behind an env split value', () => {
    expect(detachesProcess(['env', '-S', 'setsid -f cmd'])).toBe(true);
  });

  it('fails closed on an env split value that depends on the environment', () => {
    expect(detachesProcess(['env', '-S', `\${X}`])).toBe(true);
  });

  it('runs nothing for a lookup before an env split value that depends on the environment', () => {
    expect(detachesProcess(['command', '-v', 'env', '-S', `\${SHELL}`])).toBe(false);
  });

  it('fails closed on an unreadable env split value before a lookup', () => {
    expect(detachesProcess(['env', '-S', `\${SHELL}`, 'command', '-v', 'env'])).toBe(true);
  });

  it('keeps a setsid fork that runs before a lookup', () => {
    expect(detachesProcess(['setsid', '-f', 'command', '-v', 'env', '-S', `\${SHELL}`])).toBe(true);

    expect(detachesProcess(['setsid', '-f', 'command', '-v', 'env'])).toBe(true);
  });

  it('runs nothing for a lookup that no wrapper precedes', () => {
    expect(detachesProcess(['command', '-v', 'env'])).toBe(false);
  });

  it('runs nothing for a setsid that a lookup only names', () => {
    expect(detachesProcess(['command', '-v', 'setsid', '-f'])).toBe(false);
    expect(detachesProcess(['command', '-v', 'setsid', '-f', 'env'])).toBe(false);
  });

  it('does not read a -f after the command setsid runs as a fork option', () => {
    expect(detachesProcess(['setsid', 'cmd', '-f'])).toBe(false);
  });

  it.each<{ name: string; words: readonly string[]; detached: boolean }>([
    {
      name: 'a setsid short wait after fork',
      words: ['setsid', '-f', '-w', 'cmd'],
      detached: false,
    },
    {
      name: 'a setsid short wait before fork',
      words: ['setsid', '-w', '-f', 'cmd'],
      detached: false,
    },
    {
      name: 'a setsid long wait before a short fork',
      words: ['setsid', '--wait', '-f', 'cmd'],
      detached: false,
    },
    {
      name: 'a setsid long wait after a long fork',
      words: ['setsid', '--fork', '--wait', 'cmd'],
      detached: false,
    },
    {
      name: 'a setsid one-letter fork prefix',
      words: ['setsid', '--f', 'cmd'],
      detached: true,
    },
    {
      name: 'a setsid two-letter fork prefix',
      words: ['setsid', '--fo', 'cmd'],
      detached: true,
    },
    {
      name: 'a setsid three-letter fork prefix',
      words: ['setsid', '--for', 'cmd'],
      detached: true,
    },
    {
      name: 'a setsid two-letter fork prefix before a long wait',
      words: ['setsid', '--fo', '--wait', 'cmd'],
      detached: false,
    },
    {
      name: 'a setsid fork prefix longer than fork',
      words: ['setsid', '--forkx', 'cmd'],
      detached: false,
    },
    {
      name: 'a setsid fork with a value',
      words: ['setsid', '--fork=x', 'cmd'],
      detached: false,
    },
    {
      name: 'a setsid long wait after a short fork',
      words: ['setsid', '-f', '--wait', 'cmd'],
      detached: false,
    },
    { name: 'a setsid fork and wait cluster', words: ['setsid', '-fw', 'cmd'], detached: false },
    { name: 'a setsid wait and fork cluster', words: ['setsid', '-wf', 'cmd'], detached: false },
    {
      name: 'a setsid ctty fork and wait cluster',
      words: ['setsid', '-cfw', 'cmd'],
      detached: false,
    },
    {
      name: 'a setsid wait between ctty and fork',
      words: ['setsid', '-c', '-w', '-f', 'cmd'],
      detached: false,
    },
    {
      name: 'a setsid one-letter wait prefix',
      words: ['setsid', '-f', '--w', 'cmd'],
      detached: false,
    },
    {
      name: 'a setsid two-letter wait prefix',
      words: ['setsid', '-f', '--wa', 'cmd'],
      detached: false,
    },
    {
      name: 'a setsid three-letter wait prefix',
      words: ['setsid', '-f', '--wai', 'cmd'],
      detached: false,
    },
    { name: 'a setsid wait without fork', words: ['setsid', '-w', 'cmd'], detached: false },
    { name: 'a setsid ctty without fork', words: ['setsid', '--ctty', 'cmd'], detached: false },
    {
      name: 'a setsid fork and wait behind an env split value',
      words: ['env', '-S', 'setsid -f -w cmd'],
      detached: false,
    },
    {
      name: 'a setsid fork with a wait after its command',
      words: ['setsid', '-f', 'cmd', '-w'],
      detached: true,
    },
    {
      name: 'a setsid fork with a wait after the option end',
      words: ['setsid', '-f', '--', 'cmd', '-w'],
      detached: true,
    },
    {
      name: 'a setsid wait cluster with an unknown letter',
      words: ['setsid', '-fwx', 'cmd'],
      detached: true,
    },
    {
      name: 'a setsid fork with an unknown wait cluster',
      words: ['setsid', '-f', '-sw', 'cmd'],
      detached: true,
    },
    {
      name: 'a setsid fork with a wait value',
      words: ['setsid', '-f', '--wait=x', 'cmd'],
      detached: true,
    },
    {
      name: 'a setsid fork with a word longer than wait',
      words: ['setsid', '-f', '--waitx', 'cmd'],
      detached: true,
    },
    {
      name: 'a waiting setsid around a forking setsid',
      words: ['setsid', '-w', 'setsid', '-f', 'cmd'],
      detached: true,
    },
    {
      name: 'a forking setsid around a waiting setsid',
      words: ['setsid', '-f', 'setsid', '-w', 'cmd'],
      detached: true,
    },
  ])('$name', ({ words, detached }) => {
    expect(detachesProcess(words)).toBe(detached);
  });
});

describe('commandWords', () => {
  it.each([
    { name: 'a doas user option', words: ['doas', '-u', 'root', 'sh', '-c', 'cmd'] },
    { name: 'an env unset option', words: ['env', '-u', 'HOME', 'sh', '-c', 'cmd'] },
    { name: 'an env split string value', words: ['env', '-S', 'sh -c cmd'] },
    { name: 'an env split string attached value', words: ['env', '-Ssh -c cmd'] },
    { name: 'an env split string equals value', words: ['env', '--split-string=sh -c cmd'] },
    { name: 'an env chdir option', words: ['env', '--chdir', '/tmp', 'sh', '-c', 'cmd'] },
    { name: 'a nice adjustment', words: ['nice', '-n', '5', 'sh', '-c', 'cmd'] },
    { name: 'a stdbuf output option', words: ['stdbuf', '-oL', 'sh', '-c', 'cmd'] },
    { name: 'a stdbuf output value option', words: ['stdbuf', '-o', 'L', 'sh', '-c', 'cmd'] },
    { name: 'a sudo user option', words: ['sudo', '-u', 'root', 'sh', '-c', 'cmd'] },
    { name: 'a timeout signal option', words: ['timeout', '-s', 'TERM', '5', 'sh', '-c', 'cmd'] },
    { name: 'an xargs replace option', words: ['xargs', '-I', '{}', 'sh', '-c', 'cmd'] },
    {
      name: 'a chroot root argument',
      words: ['chroot', '--userspec', 'root', 'root', 'sh', '-c', 'cmd'],
    },
    { name: 'a flock lock file', words: ['flock', '-w', '5', '/tmp/lock', 'sh', '-c', 'cmd'] },
    { name: 'an ionice class', words: ['ionice', '-c', '3', 'sh', '-c', 'cmd'] },
    { name: 'a chrt priority', words: ['chrt', '-f', '1', 'sh', '-c', 'cmd'] },
    { name: 'a taskset cpu list', words: ['taskset', '-c', '0-3', 'sh', '-c', 'cmd'] },
    { name: 'a taskset attached cpu list', words: ['taskset', '-c0-3', 'sh', '-c', 'cmd'] },
    {
      name: 'a taskset long cpu list with its value attached',
      words: ['taskset', '--cpu-list=0-3', 'sh', '-c', 'cmd'],
    },
    {
      name: 'a taskset cpu list inside a cluster',
      words: ['taskset', '-ac', '0-3', 'sh', '-c', 'cmd'],
    },
    { name: 'a taskset mask', words: ['taskset', '0x3', 'sh', '-c', 'cmd'] },
    {
      name: 'an env split string after the spaced long option',
      words: ['env', '--split-string', 'sh -c cmd'],
    },
    { name: 'an unbuffer prefix', words: ['unbuffer', 'sh', '-c', 'cmd'] },
    { name: 'an env path option', words: ['env', '-P', '/tmp', 'sh', '-c', 'cmd'] },
    { name: 'an xargs max replacements option', words: ['xargs', '-J', 'x', 'sh', '-c', 'cmd'] },
  ])('reads the command head past $name', ({ words }) => {
    expect(commandWords(words).words).toEqual(['sh', '-c', 'cmd']);
  });

  it('keeps an env split string that is not a leading wrapper', () => {
    expect(commandWords(['echo', 'env', '-S', 'a b'])).toEqual({
      words: ['echo', 'env', '-S', 'a b'],
      lookup: false,
      unreadable: false,
    });
  });

  it('expands the split string of every leading env wrapper', () => {
    expect(commandWords(['env', '-i', 'env', '-S', 'sh -c cmd']).words).toEqual([
      'sh',
      '-c',
      'cmd',
    ]);

    expect(commandWords(['env', 'FOO=1', 'env', '-S', 'sh -c cmd']).words).toEqual([
      'sh',
      '-c',
      'cmd',
    ]);
  });

  it.each([
    {
      name: 'a split string that names another env split string',
      words: ['env', '-S', 'env -S hc send t1 x'],
      head: ['hc', 'send', 't1', 'x'],
    },
    {
      name: 'an env argument after a split value',
      words: ['env', '-S', 'echo', 'env', '-S', 'hello'],
      head: ['echo', 'env', '-S', 'hello'],
    },
  ])('reads the command head past $name after split expansion', ({ words, head }) => {
    expect(commandWords(words).words).toEqual(head);
  });

  it('stops reading env options at the first operand', () => {
    expect(commandWords(['env', 'echo', '-S', 'sh -c cmd']).words).toEqual([
      'echo',
      '-S',
      'sh -c cmd',
    ]);
  });

  it('expands a split value that holds only whitespace to nothing', () => {
    expect(commandWords(['env', '-S', '   ', 'hc', 'send']).words).toEqual(['hc', 'send']);
  });

  it('keeps the command start index within the word count', () => {
    expect(commandStart(['timeout']).index).toBe(1);
    expect(commandStart(['sudo', '-u']).index).toBe(2);
  });

  it.each([
    { name: 'a sudo option cluster', words: ['sudo', '-Eu', 'root', 'sh', '-c', 'cmd'] },
    { name: 'an env option cluster', words: ['env', '-iu', 'FOO', 'sh', '-c', 'cmd'] },
  ])('reads the command head past $name', ({ words }) => {
    expect(commandWords(words).words).toEqual(['sh', '-c', 'cmd']);
  });

  it('splits an env -S value with env word rules', () => {
    expect(commandWords(['env', '-S', "FOO='a b' sh -c cmd"]).words).toEqual(['sh', '-c', 'cmd']);
    expect(commandWords(['env', '-iS', 'hc send t1 x']).words).toEqual(['hc', 'send', 't1', 'x']);
  });

  it('surfaces an env -S value that depends on the environment instead of reporting no command', () => {
    expect(commandWords(['env', '-S', `\${SHELL} -c cmd`])).toEqual({
      words: [],
      lookup: false,
      unreadable: true,
    });
  });

  it('keeps an env -S value that env rejects from naming a command', () => {
    expect(commandWords(['env', '-S', 'a\\ b sh -c cmd'])).toEqual({
      words: [],
      lookup: false,
      unreadable: false,
    });
  });

  it.each([
    { name: 'a spaced abbreviation', words: ['env', '--split', 'sh -c cmd'] },
    { name: 'an attached abbreviation', words: ['env', '--split=sh -c cmd'] },
  ])('expands an abbreviated env split string: $name', ({ words }) => {
    expect(commandWords(words).words).toEqual(['sh', '-c', 'cmd']);
  });

  it('reads the command a coproc runs', () => {
    expect(commandWords(['coproc', 'hc', 'send', 't1', 'x']).words).toEqual([
      'hc',
      'send',
      't1',
      'x',
    ]);

    expect(commandWords(['coproc', 'mycop', '{', 'hc', 'send', 't1', 'x', '}']).words).toEqual([
      'hc',
      'send',
      't1',
      'x',
      '}',
    ]);
  });

  it.each([
    { name: 'a brace', keyword: '{' },
    { name: 'an if', keyword: 'if' },
    { name: 'a then', keyword: 'then' },
    { name: 'an elif', keyword: 'elif' },
    { name: 'an else', keyword: 'else' },
    { name: 'a do', keyword: 'do' },
    { name: 'a while', keyword: 'while' },
    { name: 'an until', keyword: 'until' },
  ])('reads the command head past $name keyword', ({ keyword }) => {
    expect(commandWords([keyword, 'sh', '-c', 'cmd']).words).toEqual(['sh', '-c', 'cmd']);
  });

  it('reads a wrapper operand after an option terminator', () => {
    expect(commandWords(['flock', '--', '-lockfile', 'bash', '-lc', 'cmd']).words).toEqual([
      'bash',
      '-lc',
      'cmd',
    ]);

    expect(commandWords(['command', '--', '-v', 'hc', 'send']).words).toEqual(['-v', 'hc', 'send']);
  });

  it('reads the command after a wrapper time as the external binary', () => {
    expect(commandWords(['command', 'time', '-v', 'hc', 'send']).words).toEqual(['hc', 'send']);

    expect(commandWords(['time', '-v', 'hc', 'send']).words).toEqual(['-v', 'hc', 'send']);
  });

  it('reads the command the external time binary runs', () => {
    expect(commandWords(['/usr/bin/time', '-o', '/tmp/log', 'hc', 'send']).words).toEqual([
      'hc',
      'send',
    ]);
  });

  it('treats only -p and -- as the reserved time word options', () => {
    expect(commandWords(['time', '-p', 'hc', 'send']).words).toEqual(['hc', 'send']);
    expect(commandWords(['time', '--', 'hc', 'send']).words).toEqual(['hc', 'send']);
    expect(commandWords(['time', '--', '-p', 'hc', 'send']).words).toEqual(['-p', 'hc', 'send']);

    expect(commandWords(['time', '-o', '/tmp/log', 'hc', 'send']).words).toEqual([
      '-o',
      '/tmp/log',
      'hc',
      'send',
    ]);
  });

  it('reads the command flock runs after the lock file and its other options', () => {
    expect(
      commandWords(['flock', '/tmp/lock', '-w', '5', 'sh', '-c', 'cmd 2>/dev/null']).words,
    ).toEqual(['sh', '-c', 'cmd 2>/dev/null']);
  });

  it.each(['constructor', 'toString', '__proto__'])(
    'treats the %s command name as an ordinary command',
    (name) => {
      expect(() => commandWords([name, '-x'])).not.toThrow();

      expect(commandWords([name, '-x'])).toEqual({
        words: [name, '-x'],
        lookup: false,
        unreadable: false,
      });
    },
  );

  it('marks a command lookup instead of a command', () => {
    expect(commandWords(['command', '-v', 'sh', '-c', 'cmd'])).toEqual({
      words: ['sh', '-c', 'cmd'],
      lookup: true,
      unreadable: false,
    });

    expect(commandWords(['command', '-p', '--', 'hc', 'send'])).toEqual({
      words: ['hc', 'send'],
      lookup: false,
      unreadable: false,
    });
  });
});

it.each([
  { name: 'a bare exec', words: ['exec'], runs: true },
  { name: 'an exec after a qualifier keyword', words: ['command', '!', 'exec'], runs: false },
  { name: 'an exec after a qualifier word', words: ['command', 'then', 'exec'], runs: false },
  { name: 'an exec with a name option', words: ['exec', '-a', 'name'], runs: true },
  { name: 'a negated exec', words: ['!', 'exec'], runs: true },
  { name: 'a timed exec', words: ['time', 'exec'], runs: true },
  {
    name: 'a timed exec after the portability flag',
    words: ['time', '-p', 'exec'],
    runs: true,
  },
  {
    name: 'a timed exec after an external time output option',
    words: ['/usr/bin/time', '-o', '/tmp/x.log', 'exec'],
    runs: false,
  },
  { name: 'a command-qualified exec', words: ['command', 'exec'], runs: true },
  { name: 'a builtin-qualified exec', words: ['builtin', 'exec'], runs: true },
  {
    name: 'a time word after a qualifier',
    words: ['command', 'time', 'exec'],
    runs: false,
  },
  { name: 'an exec that runs a command', words: ['exec', 'cmd'], runs: false },
  { name: 'an env exec', words: ['env', 'exec'], runs: false },
  { name: 'a sudo exec', words: ['sudo', 'exec'], runs: false },
  { name: 'a command lookup of exec', words: ['command', '-v', 'exec'], runs: false },
  { name: 'a command that is not exec', words: ['cmd'], runs: false },
])('decides whether $name changes this shell', ({ words, runs }) => {
  expect(runsRedirectionsOnlyExec(words)).toBe(runs);
});
