interface ShellOwned {
  shellId: string;
}

interface ShellFrame {
  shellId: string;
  childShells: number;
  scope: string;
}

export class ShellIdentifiers {
  shellId: string;
  scope: string;
  private childShells = 0;
  private childScopes = 0;

  constructor(shellId: string, scope: string) {
    this.shellId = shellId;
    this.scope = scope;
  }

  // Each substitution or expanding heredoc body runs in its own scope, named by its parent and an
  // ordinal that is unique within the parse.
  nextChildScope(): string {
    const ordinal = this.childScopes;

    this.childScopes += 1;

    return this.scope === '' ? String(ordinal) : `${this.scope}.${ordinal}`;
  }

  childShellIdOf(parentShellId: string): string {
    this.childShells += 1;

    return `${parentShellId}.${this.childShells}`;
  }

  childShellId(): string {
    return this.childShellIdOf(this.shellId);
  }

  // A command's id starts with the id of the shell that owns it, so replacing that prefix moves the
  // command under a child shell. Ids are dot-separated segments, so a shared text prefix alone does
  // not make the command a member of the shell.
  moveUnderShell(command: ShellOwned, shellId: string): void {
    const owned =
      command.shellId === this.shellId || command.shellId.startsWith(`${this.shellId}.`);

    if (!owned) {
      throw new Error('a command does not belong to the shell that moves it');
    }

    command.shellId = `${shellId}${command.shellId.slice(this.shellId.length)}`;
  }

  enterSubshell(): ShellFrame {
    const parentShellId = this.shellId;
    const childShellId = this.childShellId();
    const parentChildShells = this.childShells;
    const parentScope = this.scope;

    this.shellId = childShellId;
    this.childShells = 0;
    this.scope = this.nextChildScope();

    return { shellId: parentShellId, childShells: parentChildShells, scope: parentScope };
  }

  restore(frame: ShellFrame): void {
    this.shellId = frame.shellId;
    this.childShells = frame.childShells;
    this.scope = frame.scope;
  }
}
