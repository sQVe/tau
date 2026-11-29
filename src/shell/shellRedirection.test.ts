import { describe, expect, it } from 'vitest';

import { argumentsOf, inputsOf, wordsOf } from './fixtures/parsedCommands.js';
import { parseShellCommands } from './shell.js';
import { inputKind, readRedirectionOperator } from './shellRedirection.js';
import type { ShellInputKind, ShellRedirectionOperator } from './shellRedirection.js';

describe('parseShellCommands', () => {
  it.each([
    ['git commit>out', [['git', 'commit', 'out']]],
    ['git commit&>/dev/null', [['git', 'commit', '/dev/null']]],
    ['git>/dev/null commit', [['git', '/dev/null', 'commit']]],
    ['git 2>&1 commit', [['git', '2', '1', 'commit']]],
    ['git commit<in', [['git', 'commit', 'in']]],
    ['git commit>>out', [['git', 'commit', 'out']]],
    ['git commit>|out', [['git', 'commit', 'out']]],
    ['git commit<<<msg', [['git', 'commit', 'msg']]],
    ['git a&b', [['git', 'a'], ['b']]],
    ['a&&b', [['a'], ['b']]],
  ])('splits redirections from words: %s', (source, expected) => {
    expect(wordsOf(source)).toEqual(expected);
  });

  it.each([
    ['sh < commit.sh', [[{ descriptor: undefined, kind: 'file', target: 'commit.sh' }]]],
    ['sh 0< commit.sh', [[{ descriptor: '0', kind: 'file', target: 'commit.sh' }]]],
    ['sh 00< commit.sh', [[{ descriptor: '00', kind: 'file', target: 'commit.sh' }]]],
    ['sh 3< commit.sh', [[{ descriptor: '3', kind: 'file', target: 'commit.sh' }]]],
    ['sh <commit.sh > build.log', [[{ descriptor: undefined, kind: 'file', target: 'commit.sh' }]]],
    ['sh <> commit.sh', [[{ descriptor: undefined, kind: 'file', target: 'commit.sh' }]]],
    ['sh 3<> commit.sh', [[{ descriptor: '3', kind: 'file', target: 'commit.sh' }]]],
    ['sh <&3', [[{ descriptor: undefined, kind: 'duplicate', target: '3' }]]],
    ['sh 2<&1', [[{ descriptor: '2', kind: 'duplicate', target: '1' }]]],
    [
      'sh 3< commit.sh <&3',
      [
        [
          { descriptor: '3', kind: 'file', target: 'commit.sh' },
          { descriptor: undefined, kind: 'duplicate', target: '3' },
        ],
      ],
    ],
    ['sh > build.log', [[]]],
    ['sh >> build.log', [[]]],
    ['sh >&2', [[]]],
    ['sh &> build.log', [[]]],
    ["cat <<'EOF'\nbody\nEOF", [[{ descriptor: undefined, kind: 'heredoc', target: '' }]]],
    ["cat <<-'EOF'\n\tbody\n\tEOF", [[{ descriptor: undefined, kind: 'heredoc', target: '' }]]],
    ['cat <<< word', [[{ descriptor: undefined, kind: 'hereString', target: 'word' }]]],
    [
      'sh 3<<EOF < commit.sh\nbody\nEOF',
      [
        [
          { descriptor: '3', kind: 'heredoc', target: '' },
          { descriptor: undefined, kind: 'file', target: 'commit.sh' },
        ],
      ],
    ],
    [
      'sh <2<script.sh',
      [
        [
          { descriptor: undefined, kind: 'file', target: '2' },
          { descriptor: undefined, kind: 'file', target: 'script.sh' },
        ],
      ],
    ],
    ['sh >&1<script.sh', [[{ descriptor: undefined, kind: 'file', target: 'script.sh' }]]],
    [
      'sh 3< commit.sh 0>&3',
      [
        [
          { descriptor: '3', kind: 'file', target: 'commit.sh' },
          { descriptor: '0', kind: 'duplicate', target: '3' },
        ],
      ],
    ],
    [
      'sh 3< commit.sh 2>&3',
      [
        [
          { descriptor: '3', kind: 'file', target: 'commit.sh' },
          { descriptor: '2', kind: 'duplicate', target: '3' },
        ],
      ],
    ],
    [
      'sh 3< commit.sh 2>&3 <&2',
      [
        [
          { descriptor: '3', kind: 'file', target: 'commit.sh' },
          { descriptor: '2', kind: 'duplicate', target: '3' },
          { descriptor: undefined, kind: 'duplicate', target: '2' },
        ],
      ],
    ],
    ['sh 3< commit.sh >&2', [[{ descriptor: '3', kind: 'file', target: 'commit.sh' }]]],
    ['sh 0< >&1', [[]]],
    ['sh 0< <<EOF\nbody\nEOF', [[{ descriptor: undefined, kind: 'heredoc', target: '' }]]],
    [
      'sh <&3<&4',
      [
        [
          { descriptor: undefined, kind: 'duplicate', target: '3' },
          { descriptor: undefined, kind: 'duplicate', target: '4' },
        ],
      ],
    ],
  ])('records the redirections that feed standard input: %s', (source, expected) => {
    expect(inputsOf(source)).toEqual(expected);
  });

  it('records the implicit stderr duplication of a pipe-and after its own redirections', () => {
    expect(parseShellCommands('cmd 2>/dev/null |& cat &')?.[0]?.redirections).toEqual([
      { fileDescriptor: 2, operator: '>', target: '/dev/null' },
      { fileDescriptor: 2, operator: '>&', target: '1' },
    ]);
  });

  it('records a heredoc redirection where it appears among the others', () => {
    const command = parseShellCommands('cmd > out <<A 2>&1 <<B\nbody a\nA\nbody b\nB')?.[0];

    expect(command?.redirections).toEqual([
      { fileDescriptor: undefined, operator: '>', target: 'out' },
      { fileDescriptor: undefined, operator: '<<', heredoc: 0 },
      { fileDescriptor: 2, operator: '>&', target: '1' },
      { fileDescriptor: undefined, operator: '<<', heredoc: 1 },
    ]);

    expect(command?.heredocs.map(({ body }) => body)).toEqual(['body a\n', 'body b\n']);
  });

  it('splits an append of both streams', () => {
    expect(parseShellCommands('cmd &>>/tmp/x.log')?.[0]).toMatchObject({
      redirections: [{ fileDescriptor: undefined, operator: '&>>', target: '/tmp/x.log' }],
    });
  });

  it.each([
    ['git 2>&1 commit', [['git', 'commit']]],
    ['git 2>/dev/null commit', [['git', 'commit']]],
    ['git commit>out', [['git', 'commit']]],
    ['git>/dev/null commit', [['git', 'commit']]],
    ['git commit&>/dev/null', [['git', 'commit']]],
    ['git commit<<<msg', [['git', 'commit']]],
    ["echo '2'>out", [['echo', '2']]],
    ['a 2 >out', [['a', '2']]],
    ['git 12>out commit', [['git', 'commit']]],
    ['git tag v2>out', [['git', 'tag', 'v2']]],
    ['echo 2a>out', [['echo', '2a']]],
    ['cat <<EOF arg\nbody\nEOF', [['cat', 'arg']]],
    [
      'git commit > $(git push)',
      [
        ['git', 'commit'],
        ['git', 'push'],
      ],
    ],
  ])('keeps only the arguments bash passes: %s', (source, expected) => {
    expect(argumentsOf(source)).toEqual(expected);
  });

  it('does not treat <<< as a heredoc', () => {
    expect(parseShellCommands('cat <<< word\nnext')).toEqual([
      {
        words: ['cat', 'word'],
        arguments: ['cat'],
        inputs: [{ descriptor: undefined, kind: 'hereString', target: 'word' }],
        heredocs: [],
        depth: 0,
        scope: '',
        background: false,
        shellId: '0',
        pipeTarget: undefined,
        redirections: [{ fileDescriptor: undefined, operator: '<<<', target: 'word' }],
      },
      {
        words: ['next'],
        arguments: ['next'],
        inputs: [],
        heredocs: [],
        depth: 0,
        scope: '',
        background: false,
        shellId: '0',
        pipeTarget: undefined,
        redirections: [],
      },
    ]);
  });
});

describe('readRedirectionOperator', () => {
  it.each([
    ['<', { kind: 'redirection', operator: '<', end: 1 }],
    ['>', { kind: 'redirection', operator: '>', end: 1 }],
    ['>>', { kind: 'redirection', operator: '>>', end: 2 }],
    ['>|', { kind: 'redirection', operator: '>|', end: 2 }],
    ['<>', { kind: 'redirection', operator: '<>', end: 2 }],
    ['>&', { kind: 'redirection', operator: '>&', end: 2 }],
    ['<&', { kind: 'redirection', operator: '<&', end: 2 }],
    ['<<<', { kind: 'redirection', operator: '<<<', end: 3 }],
    ['<<', { kind: 'heredoc', stripsTabs: false, end: 2 }],
    ['<<-', { kind: 'heredoc', stripsTabs: true, end: 3 }],
  ])('reads the operator %s', (source, expected) => {
    expect(readRedirectionOperator(source, 0)).toEqual(expected);
  });

  it('reads the operator after the position it starts at', () => {
    expect(readRedirectionOperator('x<<-y', 1)).toEqual({
      kind: 'heredoc',
      stripsTabs: true,
      end: 4,
    });
  });
});

describe('inputKind', () => {
  it.each<[ShellRedirectionOperator, string | undefined, string, ShellInputKind | undefined]>([
    ['<', undefined, 'file', 'file'],
    ['<>', '3', 'file', 'file'],
    ['<&', undefined, '3', 'duplicate'],
    ['<<<', undefined, 'word', 'hereString'],
    ['>&', '2', '1', 'duplicate'],
    ['>&', undefined, '1', undefined],
    ['>&', '2', 'word', undefined],
    ['>>', '3', '1', undefined],
    ['>', '2', 'file', undefined],
  ])('classifies %s with descriptor %s and target %s', (operator, descriptor, target, expected) => {
    expect(inputKind(operator, descriptor, target)).toBe(expected);
  });
});
