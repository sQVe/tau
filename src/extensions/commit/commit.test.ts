import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { fakeExtensionApi } from '../../../tests/extensionApi.js';
import { createTemporaryRepository, git } from '../../../tests/gitRepository.js';
import commitExtension from './commit.js';
import { writeRepositoryFile } from './fixtures/commitTool.js';
import { guardToolCall } from './guard.js';

// Commit-extension cases start up to 34 Git processes.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const createFakePi = () => {
  const getFlagMock = vi.fn<ExtensionAPI['getFlag']>().mockReturnValue(false);

  const fake = fakeExtensionApi({
    registerFlag: vi.fn<ExtensionAPI['registerFlag']>(),
    getFlag: getFlagMock,
  });

  return {
    fakePi: fake.pi,
    registeredTool: () => fake.tools.get('commit'),
    registeredHandlers: fake.handlers,
  };
};

describe('commitExtension', () => {
  it('registers the guard and tool', () => {
    const { fakePi, registeredTool, registeredHandlers } = createFakePi();

    commitExtension(fakePi);

    expect(registeredTool()).toBeDefined();
    expect(registeredHandlers.get('tool_call')).toEqual([guardToolCall]);
  });

  it('commits without registering or reading an approval flag', async () => {
    const repositoryDirectory = await createTemporaryRepository(
      onTestFinished,
      'tau-commit-guard-',
    );

    const { fakePi, registeredTool } = createFakePi();

    const custom = vi.fn<() => Promise<string>>().mockResolvedValue('abort');

    commitExtension(fakePi);

    expect(fakePi.registerFlag).not.toHaveBeenCalled();

    for (const hasUI of [true, false]) {
      const file = hasUI ? 'interactive.txt' : 'headless.txt';

      await writeRepositoryFile(repositoryDirectory, file, 'hello\n');

      const result = await registeredTool()!.execute(
        'call',
        { groups: [{ files: [file], subject: 'feat: add file' }] },
        undefined,
        undefined,
        { cwd: repositoryDirectory, hasUI, ui: { custom } } as never,
      );

      expect(result.details).toMatchObject({ groups: [{ files: [file] }] });
    }

    expect((await git(repositoryDirectory, 'rev-list', '--all', '--count')).trim()).toBe('2');
    expect(custom).not.toHaveBeenCalled();
    expect(fakePi.getFlag).not.toHaveBeenCalled();
  });

  it("does not affect the tool's own git invocations", async () => {
    const repositoryDirectory = await createTemporaryRepository(
      onTestFinished,
      'tau-commit-guard-',
    );

    await writeRepositoryFile(repositoryDirectory, 'README.md', 'hello\n');

    const { fakePi, registeredTool } = createFakePi();

    commitExtension(fakePi);

    const tool = registeredTool();

    if (tool == null) {
      throw new Error('Expected commit tool to be registered');
    }

    const result = await tool.execute(
      'tool-call-1',
      { groups: [{ files: ['README.md'], subject: 'feat: add thing' }] },
      undefined,
      undefined,
      {
        cwd: repositoryDirectory,
        hasUI: true,
        ui: {
          custom: () => {
            throw new Error('Unexpected approval UI');
          },
        },
      } as never,
    );

    const commitCountOutput = await git(repositoryDirectory, 'rev-list', '--all', '--count');
    const commitCount = commitCountOutput.trim();

    expect(commitCount).toBe('1');

    expect(result.details).toMatchObject({
      groups: [{ files: ['README.md'], subject: 'feat: add thing' }],
    });
  });
});
