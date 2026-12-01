export type RepositoryRoot = { kind: 'root'; path: string } | { kind: 'error'; message: string };

interface GitFacts {
  exitCode: number | null;
  stdout: string;
  stderr: string;
}

export const repositoryRootFrom = (
  cwd: string,
  git: GitFacts,
  missingRepository: boolean,
): RepositoryRoot => {
  const failure = `Tau could not find the Git checkout root of ${cwd}`;

  if (missingRepository) {
    return { kind: 'root', path: cwd };
  }

  if (git.exitCode !== 0) {
    return { kind: 'error', message: `${failure}: ${git.stderr.trim()}` };
  }

  const root = git.stdout.replace(/\r?\n$/, '');

  if (root === '') {
    return {
      kind: 'error',
      message: `${failure}: git rev-parse --show-toplevel printed no path`,
    };
  }

  return { kind: 'root', path: root };
};
