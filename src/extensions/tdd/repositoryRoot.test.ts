import { expect, it } from 'vitest';

import { repositoryRootFrom } from './repositoryRoot.js';
import type { RepositoryRoot } from './repositoryRoot.js';

it.for<{
  name: string;
  git: { exitCode: number | null; stdout: string; stderr: string };
  missingRepository: boolean;
  expected: RepositoryRoot;
}>([
  {
    name: 'uses the checkout root that Git prints',
    git: { exitCode: 0, stdout: '/repo\n', stderr: '' },
    missingRepository: false,
    expected: { kind: 'root', path: '/repo' },
  },
  {
    name: 'keeps trailing spaces that belong to the checkout path',
    git: { exitCode: 0, stdout: '/repo \n', stderr: '' },
    missingRepository: false,
    expected: { kind: 'root', path: '/repo ' },
  },
  {
    name: 'uses the session directory when Git says it is not in a checkout',
    git: { exitCode: 128, stdout: '', stderr: 'fatal: not a git repository' },
    missingRepository: true,
    expected: { kind: 'root', path: '/repo/sub' },
  },
  {
    name: 'reports a Git refusal other than a missing checkout',
    git: {
      exitCode: 128,
      stdout: '',
      stderr: "fatal: detected dubious ownership in repository at '/repo'\n",
    },
    missingRepository: false,
    expected: {
      kind: 'error',
      message:
        "Tau could not find the Git checkout root of /repo/sub: fatal: detected dubious ownership in repository at '/repo'",
    },
  },
  {
    name: 'reports a missing-checkout message with another exit code',
    git: { exitCode: 1, stdout: '', stderr: 'fatal: not a git repository' },
    missingRepository: false,
    expected: {
      kind: 'error',
      message: 'Tau could not find the Git checkout root of /repo/sub: fatal: not a git repository',
    },
  },
  {
    name: 'reports a Git call that timed out',
    git: {
      exitCode: null,
      stdout: '',
      stderr: 'git rev-parse --show-toplevel timed out after 5000 ms',
    },
    missingRepository: false,
    expected: {
      kind: 'error',
      message:
        'Tau could not find the Git checkout root of /repo/sub: git rev-parse --show-toplevel timed out after 5000 ms',
    },
  },
  {
    name: 'reports a Git call that did not finish',
    git: { exitCode: null, stdout: '', stderr: 'spawn git ENOENT' },
    missingRepository: false,
    expected: {
      kind: 'error',
      message: 'Tau could not find the Git checkout root of /repo/sub: spawn git ENOENT',
    },
  },
  {
    name: 'reports a successful Git call that printed no root',
    git: { exitCode: 0, stdout: '\n', stderr: '' },
    missingRepository: false,
    expected: {
      kind: 'error',
      message:
        'Tau could not find the Git checkout root of /repo/sub: git rev-parse --show-toplevel printed no path',
    },
  },
])('$name', ({ git, missingRepository, expected }) => {
  expect(repositoryRootFrom('/repo/sub', git, missingRepository)).toEqual(expected);
});
