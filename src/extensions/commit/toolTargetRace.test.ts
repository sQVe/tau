import { expect, it, vi } from 'vitest';

import { git } from '../../../tests/gitRepository.js';
import { runGit } from '../../git.js';
import {
  commitContext,
  createTemporaryRepository,
  executeCommit,
  writeRepositoryFile,
} from './fixtures/commitTool.js';
import { createCommitTool } from './tool.js';

// Target-race cases start up to 36 Git processes.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

it('rejects a target removed from history before the snapshot and restores the index', async () => {
  const directory = await createTemporaryRepository();

  await writeRepositoryFile(directory, 'file.txt', 'original\n');
  await git(directory, 'add', 'file.txt');
  await git(directory, 'commit', '-m', 'fix: target');

  const tree = (await git(directory, 'rev-parse', 'HEAD^{tree}')).trim();
  const unrelated = (await git(directory, 'commit-tree', tree, '-m', 'unrelated')).trim();
  const index = await git(directory, 'ls-files', '--stage');

  await writeRepositoryFile(directory, 'file.txt', 'corrected\n');

  const tool = createCommitTool(async (cwd, commandArguments, options) => {
    if (commandArguments[0] === 'write-tree') {
      await git(directory, 'update-ref', 'HEAD', unrelated);
    }

    return runGit(cwd, commandArguments, options);
  });

  await expect(
    tool.execute(
      'race',
      {
        groups: [{ files: ['file.txt'], fixup: { target: 'HEAD', kind: 'fixup' } }],
      },
      undefined,
      undefined,
      commitContext(directory),
    ),
  ).rejects.toThrow(/target is no longer an ancestor of the snapshot HEAD/);

  expect((await git(directory, 'rev-parse', 'HEAD')).trim()).toBe(unrelated);
  expect(await git(directory, 'ls-files', '--stage')).toBe(index);
});

it('leaves staging untouched when HEAD moves after a rejected fixup target', async () => {
  const directory = await createTemporaryRepository();

  await writeRepositoryFile(directory, 'file.txt', 'original\n');
  await git(directory, 'add', 'file.txt');
  await git(directory, 'commit', '-m', 'fix: target');

  const tree = (await git(directory, 'rev-parse', 'HEAD^{tree}')).trim();
  const unrelated = (await git(directory, 'commit-tree', tree, '-m', 'unrelated')).trim();
  const later = (await git(directory, 'commit-tree', tree, '-m', 'later')).trim();

  await writeRepositoryFile(directory, 'file.txt', 'corrected\n');

  const tool = createCommitTool(async (cwd, commandArguments, options) => {
    if (commandArguments[0] === 'write-tree') {
      await git(directory, 'update-ref', 'HEAD', unrelated);
    }

    const result = await runGit(cwd, commandArguments, options);

    if (commandArguments[0] === 'merge-base') {
      await git(directory, 'update-ref', 'HEAD', later);
    }

    return result;
  });

  await expect(
    tool.execute(
      'race',
      {
        groups: [{ files: ['file.txt'], fixup: { target: 'HEAD', kind: 'fixup' } }],
      },
      undefined,
      undefined,
      commitContext(directory),
    ),
  ).rejects.toThrow(/Staged content or HEAD changed/);

  expect(await git(directory, 'diff', '--cached', '--name-only')).toBe('file.txt');
  expect(await git(directory, 'show', ':file.txt')).toBe('corrected');
});

it('allows earlier groups to advance HEAD before a fixup snapshot', async () => {
  const directory = await createTemporaryRepository();

  await git(directory, 'commit', '--allow-empty', '-m', 'base');
  await writeRepositoryFile(directory, 'first.txt', 'first\n');
  await writeRepositoryFile(directory, 'second.txt', 'second\n');

  const result = await executeCommit(directory, {
    groups: [
      { files: ['first.txt'], subject: 'fix: first' },
      { files: ['second.txt'], fixup: { target: 'HEAD', kind: 'fixup' } },
    ],
  });

  expect(result.details.groups).toHaveLength(2);
  expect((await git(directory, 'log', '-1', '--format=%s')).trim()).toBe('fixup! base');
});
