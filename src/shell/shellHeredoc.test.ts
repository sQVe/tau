import { describe, expect, it } from 'vitest';

import { backgroundsOf, wordsOf } from './fixtures/parsedCommands.js';
import { parseShellCommands } from './shell.js';
import { readHeredocBody } from './shellHeredoc.js';

describe('parseShellCommands', () => {
  it.each(['cat <<;', 'cat <<-;', 'cat << )'])(
    'rejects a heredoc without a delimiter: %s',
    (source) => {
      expect(parseShellCommands(source)).toBeUndefined();
    },
  );

  it.each(['cat <<', 'cat <<-'])(
    'rejects a heredoc operator with no delimiter at the end of the source: %s',
    (source) => {
      expect(parseShellCommands(source)).toBeUndefined();
    },
  );

  it('reads a heredoc body after the line ends', () => {
    expect(parseShellCommands('cat <<EOF\nbody\nEOF\nnext')).toEqual([
      {
        words: ['cat'],
        arguments: ['cat'],
        inputs: [{ descriptor: undefined, kind: 'heredoc', target: '' }],
        heredocs: [{ body: 'body\n', scope: '0' }],
        depth: 0,
        scope: '',
        background: false,
        shellId: '0',
        pipeTarget: undefined,
        redirections: [{ fileDescriptor: undefined, operator: '<<', heredoc: 0 }],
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

  it('reads a heredoc body after a continued line', () => {
    const commands = parseShellCommands('cat <<EOF &&\nbody\nEOF\nnext');

    expect(commands?.[0]?.heredocs).toEqual([{ body: 'body\n', scope: '0' }]);
    expect(commands?.map(({ words }) => words)).toEqual([['cat'], ['next']]);
  });

  it('keeps a heredoc body command inside a backtick in the background unit', () => {
    expect(backgroundsOf('echo `cat <<EOF\n$(touch x 2>/dev/null)\nEOF` &')).toEqual([
      true,
      true,
      true,
    ]);
  });

  it('keeps a heredoc body command inside a command substitution in the background unit', () => {
    expect(backgroundsOf('echo $(cat <<EOF\n$(touch x 2>/dev/null)\nEOF\n) &')).toEqual([
      true,
      true,
      true,
    ]);
  });

  it('strips leading tabs from the delimiter line only for <<-', () => {
    const stripped = parseShellCommands('cat <<-EOF\n\tbody\n\tEOF\nnext');

    expect(stripped?.map(({ words }) => words)).toEqual([['cat'], ['next']]);

    expect(parseShellCommands('cat <<EOF\n\tEOF\nEOF\nnext')?.[0]?.heredocs).toEqual([
      { body: '\tEOF\n', scope: '0' },
    ]);
  });

  it('strips every leading tab from a <<- heredoc body and its delimiter line', () => {
    expect(parseShellCommands('cat <<-EOF\n\tbody\n\tEOF\nnext')?.[0]?.heredocs).toEqual([
      { body: 'body\n', scope: '0' },
    ]);

    expect(
      parseShellCommands('cat <<-EOF\n\t\tfirst\n\n\tsecond\tkept\n\tEOF\n')?.[0]?.heredocs,
    ).toEqual([{ body: 'first\n\nsecond\tkept\n', scope: '0' }]);
  });

  it('strips every leading tab from a <<- heredoc body with a quoted delimiter', () => {
    expect(parseShellCommands("cat <<-'EOF'\n\tbody\n\tEOF\nnext")?.[0]?.heredocs).toEqual([
      { body: 'body\n', scope: undefined },
    ]);
  });

  it('records the scope of each expanding heredoc body on its owner', () => {
    const commands = parseShellCommands(
      "cd sub <<EOF\n$(a)\nEOF\ncat <<'E2'\nx\nE2\ncat <<E3\n$(b)\nE3\n",
    );

    const owners = commands?.map(({ words, heredocs, scope }) => [words, heredocs, scope]);

    expect(owners).toEqual([
      [['cd', 'sub'], [{ body: '$(a)\n', scope: '0' }], ''],
      [['cat'], [{ body: 'x\n', scope: undefined }], ''],
      [['a'], [], '0.0'],
      [['cat'], [{ body: '$(b)\n', scope: '1' }], ''],
      [[], [], ''],
      [['b'], [], '1.0'],
    ]);
  });

  it.each(["<<'EOF'", '<<"EOF"', '<<\\EOF', '<<E"O"F', "<<$'EOF'", '<<$"EOF"', '<<E\\OF'])(
    'does not parse the body of a heredoc with a quoted delimiter: %s',
    (operator) => {
      const commands = parseShellCommands(`cat ${operator}\n$(git commit)\nEOF\n`);

      expect(commands?.flatMap(({ words }) => words)).toEqual(['cat']);
    },
  );

  it('parses the body of a heredoc with an unquoted delimiter', () => {
    const commands = parseShellCommands('cat <<EOF\n$(git commit)\nEOF\n');

    expect(commands?.map(({ words }) => words)).toContainEqual(['git', 'commit']);
  });

  it('parses the body of a heredoc after a quoted word of another command', () => {
    const commands = parseShellCommands("echo 'x'\ncat <<EOF\n$(git commit)\nEOF\n");

    expect(commands?.map(({ words }) => words)).toContainEqual(['git', 'commit']);
  });

  it('reads the body of a heredoc that starts the source', () => {
    const commands = parseShellCommands('<<EOF cat\n$(git commit)\nEOF\n');

    expect(commands?.map(({ words }) => words)).toContainEqual(['git', 'commit']);
  });

  it('reads an empty heredoc when the source ends after the operator', () => {
    expect(parseShellCommands('cat <<EOF')).toEqual([
      {
        words: ['cat'],
        arguments: ['cat'],
        inputs: [{ descriptor: undefined, kind: 'heredoc', target: '' }],
        heredocs: [{ body: '', scope: '0' }],
        depth: 0,
        scope: '',
        background: false,
        shellId: '0',
        pipeTarget: undefined,
        redirections: [{ fileDescriptor: undefined, operator: '<<', heredoc: 0 }],
      },
    ]);
  });

  it('keeps the heredoc body free of a phantom line at the end of the source', () => {
    expect(parseShellCommands('cat <<EOF\nbody\n')?.[0]?.heredocs).toEqual([
      { body: 'body\n', scope: '0' },
    ]);
  });

  it('strips every leading tab, and only leading tabs, before comparing the delimiter', () => {
    expect(parseShellCommands('cat <<-ab\na\tb\nab\nnext')?.[0]?.heredocs).toEqual([
      { body: 'a\tb\n', scope: '0' },
    ]);

    const commands = parseShellCommands('cat <<-EOF\n\t\tEOF\nnext');

    expect(commands?.[0]?.heredocs).toEqual([{ body: '', scope: '0' }]);
    expect(commands?.map(({ words }) => words)).toContainEqual(['next']);
  });

  it.each([
    ['an unquoted $(...) delimiter', 'cat <<$(git commit)\nbody\n$(git commit)\n', [['cat']]],
    ['a quoted $(...) delimiter', 'cat <<"$(git commit)"\nbody\n$(git commit)\n', [['cat']]],
    ['an unquoted backtick delimiter', 'cat <<`git commit`\nbody\n`git commit`\n', [['cat']]],
    ['a double-quoted backtick delimiter', 'cat <<"`git commit`"\nbody\n`git commit`\n', [['cat']]],
    [
      'an unquoted $(...) delimiter with a body that expands',
      'cat <<$(git commit)\n$(git push)\n',
      [['cat'], ['git', 'push']],
    ],
    [
      'a quoted $(...) delimiter with a body that does not expand',
      'cat <<"$(git commit)"\n$(git push)\n',
      [['cat']],
    ],
    [
      'several unquoted substitutions in one delimiter',
      'cat <<$(git commit)$(git push)\nbody\n',
      [['cat']],
    ],
  ])('adds no commands from %s', (_label, source, expected) => {
    expect(wordsOf(source)).toEqual(expected);
  });

  it.each(['`EOF`', '$(echo EOF)', `\${E}`, '$'])(
    'parses the body of a heredoc whose delimiter is %s',
    (delimiter) => {
      const commands = parseShellCommands(`cat <<${delimiter}\n$(git commit)\n${delimiter}\n`);

      expect(commands?.map(({ words }) => words)).toContainEqual(['git', 'commit']);
    },
  );
});

describe('readHeredocBody', () => {
  it.each([
    [
      'a body before the delimiter line',
      'body\nEOF\nrest',
      0,
      { delimiter: 'EOF', stripsTabs: false },
      { body: 'body\n', end: 9 },
    ],
    [
      'a last line without a newline',
      'body\nEOF',
      0,
      { delimiter: 'EOF', stripsTabs: false },
      { body: 'body\n', end: 9 },
    ],
    [
      'a tab-stripped body and delimiter line',
      '\tbody\n\tEOF\n',
      0,
      { delimiter: 'EOF', stripsTabs: true },
      { body: 'body\n', end: 11 },
    ],
    [
      'every leading tab of each body line stripped',
      '\t\ta\n\tb\t\n\tEOF\n',
      0,
      { delimiter: 'EOF', stripsTabs: true },
      { body: 'a\nb\t\n', end: 13 },
    ],
    [
      'a body line of tabs only left empty',
      '\t\nEOF\n',
      0,
      { delimiter: 'EOF', stripsTabs: true },
      { body: '\n', end: 6 },
    ],
    [
      'a tab that only strips when the operator asks',
      '\tbody\n\tEOF\n',
      0,
      { delimiter: 'EOF', stripsTabs: false },
      { body: '\tbody\n\tEOF\n', end: 11 },
    ],
    [
      'an inner tab that is not stripped',
      'a\tb\nab\n',
      0,
      { delimiter: 'ab', stripsTabs: true },
      { body: 'a\tb\n', end: 7 },
    ],
    [
      'a body that starts at a later position',
      'x\nbody\nEOF\n',
      2,
      { delimiter: 'EOF', stripsTabs: false },
      { body: 'body\n', end: 11 },
    ],
    [
      'a source without the delimiter',
      'a\nb\n',
      0,
      { delimiter: 'EOF', stripsTabs: false },
      { body: 'a\nb\n', end: 4 },
    ],
    [
      'a position at the end of the source',
      'abc',
      3,
      { delimiter: 'EOF', stripsTabs: false },
      { body: '', end: 3 },
    ],
  ])('reads the heredoc body given %s', (_label, source, position, delimiter, expected) => {
    expect(readHeredocBody(source, position, delimiter)).toEqual(expected);
  });
});
