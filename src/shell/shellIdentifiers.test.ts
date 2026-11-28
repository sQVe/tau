import { describe, expect, it } from 'vitest';

import { shellIdsOf } from './fixtures/parsedCommands.js';
import { parseShellCommands } from './shell.js';
import { ShellIdentifiers } from './shellIdentifiers.js';

describe('parseShellCommands', () => {
  it('gives each pipeline element its own child shell', () => {
    expect(shellIdsOf('a | b | c; d')).toEqual(['0.1', '0.2', '0.3', '0']);
  });

  it('keeps a compound pipeline element in its own child shell', () => {
    expect(shellIdsOf('a | { b; c; }')).toEqual(['0.1', '0.2', '0.2', '0.2']);
    expect(shellIdsOf('a | { b && c; }')).toEqual(['0.1', '0.2', '0.2', '0.2']);
    expect(shellIdsOf('a | { b\nc; }')).toEqual(['0.1', '0.2', '0.2', '0.2']);
    expect(shellIdsOf('{ a; b; } | cat')).toEqual(['0.1', '0.1', '0.1', '0.2']);
  });

  it('keeps an exec in a compound pipeline element out of the parent shell', () => {
    expect(shellIdsOf('a | { exec 2>/dev/null; b; }')).toEqual(['0.1', '0.2', '0.2', '0.2']);
  });

  it('gives a backgrounded unit its own child shell and keeps its members together', () => {
    expect(shellIdsOf('{ exec 2>/dev/null; cmd & } &')).toEqual(['0.2', '0.2.1', '0.2']);
  });

  it('gives a command substitution and a backtick their own child shells', () => {
    expect(shellIdsOf('echo $(true)')).toEqual(['0', '0.1']);
    expect(shellIdsOf('echo `true`')).toEqual(['0', '0.1']);
    expect(shellIdsOf('echo $(true $(false))')).toEqual(['0', '0.1', '0.1.1']);
  });

  it('puts a heredoc body substitution under its owner shell', () => {
    expect(shellIdsOf('cat <<EOF &\n$(cmd)\nEOF')).toEqual(['0.1', '0.1.2.1']);
    expect(shellIdsOf('cat <<EOF | grep\n$(cmd)\nEOF')).toEqual(['0.1', '0.2', '0.1.3.1']);
  });

  it.each([
    ['a; b', ['', '']],
    ['a; $(b); c', ['', '', '0', '']],
    ['$( $(x) )', ['', '0', '0.1']],
    ['`a`', ['', '0']],
    ['cat <<EOF\n$(x)\nEOF', ['', '', '0.0']],
    ["cat <<'EOF'\nx\nEOF", ['', '']],
  ])('gives each substitution its own scope: %s', (source, expected) => {
    const scopes = parseShellCommands(source)?.map(({ scope }) => scope);

    expect(scopes).toEqual(expected);
  });
});

describe('ShellIdentifiers', () => {
  it('names each child shell under its parent and counts children per shell', () => {
    const identifiers = new ShellIdentifiers('0', '');

    expect(identifiers.childShellId()).toBe('0.1');
    expect(identifiers.childShellId()).toBe('0.2');
    expect(identifiers.childShellIdOf('0.1')).toBe('0.1.3');
  });

  it('names each scope by its parent and an ordinal that never repeats', () => {
    const identifiers = new ShellIdentifiers('0', '1');

    expect(identifiers.nextChildScope()).toBe('1.0');
    expect(identifiers.nextChildScope()).toBe('1.1');
    expect(identifiers.childShellId()).toBe('0.1');
    expect(identifiers.nextChildScope()).toBe('1.2');
  });

  it('saves the child count after the subshell takes its own id and restores it', () => {
    const identifiers = new ShellIdentifiers('0', '');

    identifiers.childShellId();
    identifiers.childShellId();

    const frame = identifiers.enterSubshell();

    expect(identifiers.shellId).toBe('0.3');
    expect(identifiers.scope).toBe('0');
    expect(identifiers.childShellId()).toBe('0.3.1');

    identifiers.restore(frame);

    expect(identifiers.shellId).toBe('0');
    expect(identifiers.scope).toBe('');
    expect(identifiers.childShellId()).toBe('0.4');
  });

  it('moves a command under a child shell by replacing the parent prefix', () => {
    const identifiers = new ShellIdentifiers('0.1', '');
    const command = { shellId: '0.1.2' };

    identifiers.moveUnderShell(command, '0.3');

    expect(command.shellId).toBe('0.3.2');
  });

  it('refuses to move a command that belongs to another shell', () => {
    const identifiers = new ShellIdentifiers('0.1', '');
    const command = { shellId: '0.2.1' };

    expect(() => {
      identifiers.moveUnderShell(command, '0.3');
    }).toThrow(Error);

    expect(command.shellId).toBe('0.2.1');
  });

  it('refuses a command whose shell id only shares a text prefix with the current shell', () => {
    const identifiers = new ShellIdentifiers('0.1', '');
    const command = { shellId: '0.10.1' };

    expect(() => {
      identifiers.moveUnderShell(command, '0.3');
    }).toThrow(Error);

    expect(command.shellId).toBe('0.10.1');
  });
});
