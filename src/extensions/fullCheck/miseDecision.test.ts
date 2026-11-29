import { expect, it } from 'vitest';

import { decideMiseSpawn } from './miseDecision.js';

const facts = {
  argv: ['pnpm', 'check'],
  root: '/checkout',
  stateDirectory: '/checkout/.tau/mise/state',
  cacheDirectory: '/checkout/.tau/mise/cache',
};

const miseEnvironment = {
  MISE_STATE_DIR: '/checkout/.tau/mise/state',
  MISE_CACHE_DIR: '/checkout/.tau/mise/cache',
  MISE_TRUSTED_CONFIG_PATHS: '/checkout',
  MISE_AUTO_INSTALL: 'false',
  MISE_EXEC_AUTO_INSTALL: 'false',
};

it.each([
  {
    name: 'no mise config in the checkout',
    miseConfigFile: undefined,
    miseExecutable: '/usr/bin/mise',
    expected: {
      command: 'pnpm',
      commandArguments: ['check'],
      environment: undefined,
      note: undefined,
    },
  },
  {
    name: 'a mise config but no mise executable',
    miseConfigFile: 'mise.toml',
    miseExecutable: undefined,
    expected: {
      command: 'pnpm',
      commandArguments: ['check'],
      environment: undefined,
      note: 'Found mise.toml in the checkout, but no mise executable is on PATH. Running the command without mise.',
    },
  },
  {
    name: 'a mise config and a mise executable',
    miseConfigFile: '.tool-versions',
    miseExecutable: '/usr/bin/mise',
    expected: {
      command: '/usr/bin/mise',
      commandArguments: ['exec', '--', 'pnpm', 'check'],
      environment: miseEnvironment,
      note: undefined,
    },
  },
])('$name', ({ miseConfigFile, miseExecutable, expected }) => {
  expect(decideMiseSpawn({ ...facts, miseConfigFile, miseExecutable })).toEqual(expected);
});
