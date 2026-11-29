import { describe, expect, it } from 'vitest';

import {
  argumentsOf,
  backgroundsOf,
  groupsOf,
  pipeTargetsOf,
  wordsOf,
} from './fixtures/parsedCommands.js';
import { parseShell, parseShellCommands } from './shell.js';

describe('parseShellCommands', () => {
  it('records a background command and its redirections', () => {
    expect(parseShellCommands('cmd 2>/dev/null &')?.[0]).toMatchObject({
      background: true,
      redirections: [{ fileDescriptor: 2, operator: '>', target: '/dev/null' }],
    });

    expect(parseShellCommands('cmd > /tmp/x.log 2>&1 &')?.[0]).toMatchObject({
      background: true,
      redirections: [
        { fileDescriptor: undefined, operator: '>', target: '/tmp/x.log' },
        { fileDescriptor: 2, operator: '>&', target: '1' },
      ],
    });

    expect(parseShellCommands('cmd &>/dev/null &')?.[0]).toMatchObject({
      background: true,
      redirections: [{ fileDescriptor: undefined, operator: '&>', target: '/dev/null' }],
    });
  });

  it('does not mark an and-list as background', () => {
    expect(backgroundsOf('cmd && other')).toEqual([false, false]);
  });

  it('marks every command in a background pipeline or list unit', () => {
    expect(backgroundsOf('cmd 2>/dev/null | cat &')).toEqual([true, true]);
    expect(backgroundsOf('cmd 2>/dev/null & cat')).toEqual([true, false]);
    expect(backgroundsOf('cmd && other &')).toEqual([true, true]);
    expect(backgroundsOf('cmd 2>/dev/null && ( other ) &')).toEqual([true, true]);
    expect(backgroundsOf('cmd; other &')).toEqual([false, true]);
  });

  it('backgrounds only the command that ends a list inside a foreground group', () => {
    expect(backgroundsOf('( a; b & )')).toEqual([false, true]);
  });

  it('keeps an ampersand inside a compound away from the enclosing unit', () => {
    expect(backgroundsOf('a && { b & }')).toEqual([false, true, false]);
    expect(backgroundsOf('producer | { consumer & }')).toEqual([false, true, false]);
  });

  it('backgrounds a whole and-list when the ampersand follows the compound', () => {
    expect(backgroundsOf('a && { b; } &')).toEqual([true, true, true]);
  });

  it('opens a compound nested inside another compound', () => {
    expect(groupsOf('{ if a; then b; fi & }')).toEqual([undefined, undefined, 0, 0]);
    expect(groupsOf('{ case x in a) b ;; esac & }')).toEqual([undefined, undefined, 0, 0]);
    expect(groupsOf('{ { a; } & }')).toEqual([undefined, 0, 0]);
  });

  it('records the next pipeline element on each command that writes to a pipe', () => {
    expect(pipeTargetsOf('a | b | c > log')).toEqual([1, 2, undefined]);
    expect(pipeTargetsOf('a && b')).toEqual([undefined, undefined]);
    expect(pipeTargetsOf('{ a; b; } | c')).toEqual([3, 3, 3, undefined]);
  });

  it('points a pipe at the first command of an element that opens a group', () => {
    expect(pipeTargetsOf('a | (b > log)')).toEqual([2, undefined, undefined, undefined]);
    expect(pipeTargetsOf('a | (b) > log')).toEqual([2, undefined, undefined, undefined]);

    expect(pipeTargetsOf('a | ((b))')).toEqual([
      3,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('offsets the pipe target of a spliced sub-parse into the outer list', () => {
    expect(pipeTargetsOf('echo `a | b`')).toEqual([undefined, 2, undefined]);

    expect(pipeTargetsOf('cat <<EOF\n$(a | b)\nEOF')).toEqual([undefined, undefined, 3, undefined]);
  });

  it('keeps an inner pipe target when a group follows a heredoc body', () => {
    expect(pipeTargetsOf('cat <<EOF\n$(a | b)\nEOF\n(c)')).toEqual([
      undefined,
      undefined,
      3,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('does not give a spliced command the pipe target of the element that contains it', () => {
    expect(pipeTargetsOf('echo $(a) | cat')).toEqual([2, undefined, undefined]);
    expect(pipeTargetsOf('echo `a` | cat')).toEqual([2, undefined, undefined]);

    expect(pipeTargetsOf('cat <<EOF\n$(a)\nEOF\nb | c')).toEqual([
      undefined,
      3,
      undefined,
      undefined,
    ]);
  });

  it('keeps an inner pipeline target when an enclosing element is also piped', () => {
    expect(pipeTargetsOf('{ a | b; } | c')).toEqual([1, 3, 3, undefined]);
  });

  it('records the group start on the command that closes the group', () => {
    expect(groupsOf('( a; b ) > out')).toEqual([undefined, undefined, undefined, 1]);
  });

  it('offsets the group of a backtick group into the outer list', () => {
    expect(groupsOf('echo `( a )`')).toEqual([undefined, undefined, undefined, 2]);
  });

  it('keeps a case pattern paren from closing an enclosing group', () => {
    expect(groupsOf('( case x in a) b ;; esac )')).toEqual([undefined, undefined, undefined, 1, 1]);
  });

  it('reads a case inside a command substitution', () => {
    const commands = parseShellCommands('echo $(case x in a) b ;; c) d ;; esac)');

    expect(commands?.map(({ words }) => words)).toContainEqual(['b']);
    expect(commands?.map(({ words }) => words)).toContainEqual(['d']);
  });

  it.each([
    ['a pipeline with |&', 'printf example 2>/dev/null |& cat', [false, false]],
    ['a pipeline with |& and a trailing ampersand', 'cmd 2>/dev/null |& cat &', [true, true]],
    [
      'a pipeline broken across a newline with a trailing ampersand',
      'nohup cmd 2>/dev/null |\n  cat &',
      [true, true],
    ],
    [
      'an outer command before a substitution with an inner ampersand',
      'printf example 2>/dev/null; printf "%s" "$(true &)"',
      [false, false, true],
    ],
    [
      'an and-list broken across a newline with a trailing ampersand',
      'nohup cmd 2>/dev/null &&\n  other &',
      [true, true],
    ],
    [
      'an or-list broken across a newline with a trailing ampersand',
      'nohup cmd 2>/dev/null ||\n  other &',
      [true, true],
    ],
    [
      'an and-list broken across a newline without a trailing ampersand',
      'cmd 2>/dev/null &&\n  other',
      [false, false],
    ],
    [
      'a heredoc body command before a background unit',
      'cat <<EOF\n$(touch x 2>/dev/null)\nEOF\nother &',
      [false, true, false],
    ],
    ['an if compound with a trailing ampersand', 'if a; then b; fi &', [true, true, true]],
    ['a brace compound with a trailing ampersand', '{ a; } &', [true, true]],
    ['a negated brace compound with a trailing ampersand', '! { a; } &', [true, true]],
    ['a timed brace compound with a trailing ampersand', 'time { a; } &', [true, true]],
    [
      'a timed brace compound after a time output option',
      'time -o /tmp/x.log { a; } &',
      [false, true],
    ],
    [
      'an external time before a brace argument',
      '/usr/bin/time -o /tmp/x.log { a; } &',
      [false, true],
    ],
    ['a wrapper before a brace argument', 'sudo { a; } &', [false, true]],
    ['an env assignment before a brace argument', 'env FOO=1 { a; } &', [false, true]],
    [
      'a heredoc body read after its owner is backgrounded',
      'cat <<EOF &\n$(grep x 2>/dev/null)\nEOF',
      [true, true],
    ],
    ['a background inside an if compound', 'if a; then b & fi', [false, true, false]],
    [
      'a command before an if compound with a trailing ampersand',
      'a; if b; then c; fi &',
      [false, true, true, true],
    ],
    [
      'an and-list before a backgrounded brace compound',
      'a 2>/dev/null && { b; } &',
      [true, true, true],
    ],
    [
      'a brace compound before a backgrounded and-list',
      '{ b 2>/dev/null; } && c &',
      [true, true, true],
    ],
    [
      'an and-list after a separator before a backgrounded brace compound',
      'a; b 2>/dev/null && { c; } &',
      [false, true, true, true],
    ],
  ])(
    'marks background inside the unit that ends with an ampersand: %s',
    (_name, source, expected) => {
      expect(backgroundsOf(source)).toEqual(expected);
    },
  );

  it('reads a case pattern as words that run nothing', () => {
    expect(wordsOf('case $x in git|commit) echo ok ;; esac')).toEqual([
      ['case', '$x', 'in'],
      ['echo', 'ok'],
      ['esac'],
    ]);

    expect(argumentsOf('case $x in git|commit) echo ok ;; esac')).toEqual([
      ['case', '$x', 'in'],
      ['echo', 'ok'],
      ['esac'],
    ]);
  });

  it.each(['fi', 'done', '}'])(
    'keeps a case pattern that spells the %s keyword out of the command',
    (pattern) => {
      expect(wordsOf(`case x in ${pattern}) echo ok ;; esac`)).toEqual([
        ['case', 'x', 'in'],
        ['echo', 'ok'],
        ['esac'],
      ]);
    },
  );

  it('keeps a quoted case closer out of the command', () => {
    expect(wordsOf("case x in 'esac') echo ok ;; esac")).toEqual([
      ['case', 'x', 'in'],
      ['echo', 'ok'],
      ['esac'],
    ]);
  });

  it('records the command after a case whose pattern list is empty', () => {
    expect(wordsOf('case x in esac; echo ok')).toEqual([
      ['case', 'x', 'in', 'esac'],
      ['echo', 'ok'],
    ]);
  });

  it('records a detached command after a case whose pattern list is empty', () => {
    expect(parseShellCommands('case $x in esac; nohup cmd 2>/dev/null &')).toContainEqual(
      expect.objectContaining({ arguments: ['nohup', 'cmd'], background: true }),
    );
  });

  it('backgrounds only a case pattern list member that ends with an ampersand', () => {
    expect(backgroundsOf('case x in a) b & ;; esac')).toEqual([false, true, false]);
  });

  it.each([
    ['ls # one\nstatus', [['ls'], ['status']]],
    ['# one', []],
    ['ls a#b', [['ls', 'a#b']]],
    ['ls "#x" ; echo', [['ls', '#x'], ['echo']]],
    ['ls # trailing', [['ls']]],
    ['echo @(#foo); ls', [['echo', '@'], ['#foo'], ['ls']]],
    ['(# one\nls)', [['ls']]],
  ])('skips comments only at the start of a word: %s', (source, expected) => {
    expect(wordsOf(source)).toEqual(expected);
  });

  it.each([
    [
      '(cd x); git commit',
      [
        ['cd', 'x'],
        ['git', 'commit'],
      ],
    ],
    ['a ) b', [['a'], ['b']]],
    ['echo $(a (b) c) d', [['echo', '$(a (b) c)', 'd'], ['a'], ['b'], ['c']]],
    ['echo "$(a (b) c)" d', [['echo', '$(a (b) c)', 'd'], ['a'], ['b'], ['c']]],
    ['echo $(a ((b)) c) d', [['echo', '$(a ((b)) c)', 'd'], ['a'], ['b'], ['c']]],
  ])('tracks parenthesis nesting: %s', (source, expected) => {
    const actual = wordsOf(source);

    expect(actual?.length).toBe(expected.length);
    expect(actual).toEqual(expect.arrayContaining(expected));
  });

  it.each([
    ['bash -c "git commit -m $msg"', [['bash', '-c', 'git commit -m $msg']]],
    ['echo "a$b c"', [['echo', 'a$b c']]],
    ['echo "a\\$b"', [['echo', 'a$b']]],
    ['echo "a\\`b"', [['echo', 'a`b']]],
    ['echo "a\\"b"', [['echo', 'a"b']]],
    ['echo "a\\\\b"', [['echo', 'a\\b']]],
    ['echo "a\\nb"', [['echo', 'a\\nb']]],
    ['echo "a\\\nb"', [['echo', 'ab']]],
    ['echo "a$\'x\'b"', [['echo', "a$'x'b"]]],
    ['echo "a$"b', [['echo', 'a$b']]],
  ])('reads double-quoted text: %s', (source, expected) => {
    expect(wordsOf(source)).toEqual(expected);
  });

  it.each([
    ['echo a\\\nb', [['echo', 'ab']]],
    ['echo a\\ b', [['echo', 'a b']]],
    ['echo a\\', [['echo', 'a\\']]],
    ['echo a\\\n', [['echo', 'a']]],
    ['echo \\\nb', [['echo', 'b']]],
  ])('reads backslashes outside quotes: %s', (source, expected) => {
    expect(wordsOf(source)).toEqual(expected);
  });

  it.each([
    [
      'echo `a \\$b`',
      [
        ['echo', '`a $b`'],
        ['a', '$b'],
      ],
    ],
    [
      'echo `a \\\\ b`',
      [
        ['echo', '`a \\ b`'],
        ['a', ' b'],
      ],
    ],
    [
      'echo `a \\nb`',
      [
        ['echo', '`a \\nb`'],
        ['a', 'nb'],
      ],
    ],
  ])('reads backticks: %s', (source, expected) => {
    const actual = wordsOf(source);

    expect(actual?.length).toBe(expected.length);
    expect(actual).toEqual(expect.arrayContaining(expected));
  });

  it.each([
    ["echo $'a b'", ['echo', 'a b']],
    ["echo $'a\\'b'", ['echo', "a'b"]],
    ["echo $'a\\\\' b", ['echo', 'a\\', 'b']],
    ['echo $"a b"', ['echo', 'a b']],
    ['echo $"a $b"', ['echo', 'a $b']],
    ['echo $"a$\'b\'"', ['echo', "a$'b'"]],
    ['echo $ b', ['echo', '$', 'b']],
    ['echo $', ['echo', '$']],
    ['echo a$', ['echo', 'a$']],
    [`echo \${a:-commit}`, ['echo', `\${a:-commit}`]],
    [`echo \${a}b`, ['echo', `\${a}b`]],
    [`echo \${a:-$'\\x41'}`, ['echo', `\${a:-A}`]],
    [`echo "\${a:-$'b'}"`, ['echo', `\${a:-$'b'}`]],
    ['echo $(a)b', ['echo', '$(a)b']],
  ])('reads dollar forms: %s', (source, expected) => {
    expect(wordsOf(source)?.[0]).toEqual(expected);
  });

  it.each([
    ["$'com\\x6dit'", 'commit'],
    ["$'\\x6'", '\u0006'],
    ["$'\\x'", '\\x'],
    ["$'com\\x{6d}it'", 'commit'],
    ["$'com\\x{06Dit'", 'commit'],
    ["$'com\\x{2000000000006d}it'", 'commit'],
    ["$'com\\155it'", 'commit'],
    ["$'\\0'", ''],
    ["$'\\1555'", 'm5'],
    ["$'com\\u006dit'", 'commit'],
    ["$'\\U0001F600'", '\u{1F600}'],
    ["$'\\U0010FFFF'", '\u{10FFFF}'],
    ["g$'\\U00110000'it", 'g\uFFFDit'],
    ["$'\\cA\\c?'", '\u0001\u007F'],
    ["$'\\ca\\c1\\c\\\\x'", '\u0001\u0011\u001Cx'],
    ["$'\\c'", '\\c'],
    ["$'com\\0x'mit", 'commit'],
    ["$'com\\x{}x'mit", 'commit'],
    ["$'\\u'", '\\u'],
    ["$'\\a\\b\\e\\E\\f\\n\\r\\t\\v'", '\u0007\b\u001B\u001B\f\n\r\t\v'],
    ["$'\\\\\\'\\\"\\?'", '\\\'"?'],
    ["$'\\q'", '\\q'],
  ])('decodes ANSI-C escapes: %s', (source, expected) => {
    expect(wordsOf(source)).toEqual([[expected]]);
  });

  it.each([
    "echo $'abc",
    "echo $'abc\\",
    'echo `abc',
    'echo `abc\\',
    'echo ${abc',
    'echo $(abc',
    "echo 'abc",
    'echo "abc',
    'echo "abc\\',
  ])('rejects unterminated input: %s', (source) => {
    expect(parseShellCommands(source)).toBeUndefined();
  });

  it('rejects deeply nested input instead of overflowing the stack', () => {
    const depth = 20000;
    const source = `${'$('.repeat(depth)}a${')'.repeat(depth)}`;

    expect(parseShellCommands(source)).toBeUndefined();
  });

  it('rejects deeply nested parameter expansions instead of overflowing the stack', () => {
    const depth = 20000;

    expect(parseShellCommands('${'.repeat(depth))).toBeUndefined();
  });

  it('reports nesting past the parser budget apart from invalid syntax', () => {
    const depth = 200;
    const nested = `${'$('.repeat(depth)}a${')'.repeat(depth)}`;

    expect(parseShell(nested)).toEqual({ kind: 'tooDeep' });
    expect(parseShell('${'.repeat(depth))).toEqual({ kind: 'tooDeep' });
    expect(parseShell('echo "')).toEqual({ kind: 'unparseable' });
  });

  it.each([
    ['(a)', [['a', 1]]],
    ['((a))', [['a', 2]]],
    [
      '(a) (b)',
      [
        ['a', 1],
        ['b', 1],
      ],
    ],
    [
      '(a; b) c',
      [
        ['a', 1],
        ['b', 1],
        ['c', 0],
      ],
    ],
  ])('records the parenthesis depth: %s', (source, expected) => {
    const depths = parseShellCommands(source)
      ?.filter(({ words }) => words.length > 0)
      .map(({ words, depth }) => [words[0], depth]);

    expect(depths).toEqual(expected);
  });

  it('splits words at tabs', () => {
    expect(wordsOf('git\tcommit')).toEqual([['git', 'commit']]);
  });

  it('keeps command substitution text in one word across separators', () => {
    const actual = wordsOf('echo $(a; b | c & d\ne) f');

    expect(actual?.[0]).toEqual(['echo', '$(a; b | c & d\ne)', 'f']);
    expect(actual).toContainEqual(['e']);
  });

  it('lists commands from backticks inside double quotes', () => {
    const actual = wordsOf('echo "a `git commit`"');

    expect(actual).toEqual([
      ['echo', 'a `git commit`'],
      ['git', 'commit'],
    ]);
  });
});
