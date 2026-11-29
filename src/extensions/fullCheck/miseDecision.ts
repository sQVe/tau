export interface MiseFacts {
  argv: string[];
  root: string;
  miseConfigFile: string | undefined;
  miseExecutable: string | undefined;
  stateDirectory: string;
  cacheDirectory: string;
}

export type MiseSpawn =
  | { command: string; commandArguments: string[] }
  | { command: string; commandArguments: string[]; note: string }
  | {
      command: string;
      commandArguments: string[];
      // Added to the inherited environment.
      environment: Readonly<Record<string, string>>;
    };

const miseEnvironment = (facts: MiseFacts): Readonly<Record<string, string>> => ({
  MISE_STATE_DIR: facts.stateDirectory,
  MISE_CACHE_DIR: facts.cacheDirectory,
  MISE_TRUSTED_CONFIG_PATHS: facts.root,
  MISE_AUTO_INSTALL: 'false',
  MISE_EXEC_AUTO_INSTALL: 'false',
});

export const decideMiseSpawn = (facts: MiseFacts): MiseSpawn => {
  const [command = '', ...commandArguments] = facts.argv;

  if (facts.miseConfigFile === undefined) {
    return { command, commandArguments };
  }

  if (facts.miseExecutable === undefined) {
    const note = `Found ${facts.miseConfigFile} in the checkout, but no mise executable is on PATH. Running the command without mise.`;

    return { command, commandArguments, note };
  }

  return {
    command: facts.miseExecutable,
    commandArguments: ['exec', '--', ...facts.argv],
    environment: miseEnvironment(facts),
  };
};
