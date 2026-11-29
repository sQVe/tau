import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { expect, it, onTestFinished } from 'vitest';

import { temporaryDirectory } from '../../tests/temporaryDirectoryHarness.js';
import { codingSetText } from './guideRuns.js';
import type { GuideRuns } from './guideRuns.js';
import {
  bundledInstructionsDirectory,
  defaultInstructionSetNames,
  instructionTexts,
  readInstructionSections,
  readInstructionSet,
} from './instructions.js';
import type { GuideSnapshot } from './stommeGuides/stommeGuides.js';

const brokenSnapshot = {
  kind: 'broken',
  root: '/project',
  reason: 'the guides are damaged',
} satisfies GuideSnapshot;

const guideRuns = (snapshot: () => Promise<GuideSnapshot>): Pick<GuideRuns, 'snapshot'> => ({
  snapshot,
});

it('reads the selected sets in the fixed order and leaves the coding set to the guides', async () => {
  const directory = temporaryDirectory(onTestFinished, 'tau-instructions-order-');

  await writeFile(join(directory, 'writing.md'), 'Writing rules.\n');
  await writeFile(join(directory, 'workflow.md'), 'Workflow rules.\n');

  const sections = await readInstructionSections(['workflow', 'coding', 'writing'], directory);

  expect(sections).toEqual([
    { kind: 'file', text: 'Writing rules.' },
    { kind: 'coding' },
    { kind: 'file', text: 'Workflow rules.' },
  ]);
});

it('rejects a blank set with a message that names its path', async () => {
  const directory = temporaryDirectory(onTestFinished, 'tau-instructions-empty-');
  const path = join(directory, 'writing.md');

  await writeFile(path, '  \n\n');

  await expect(readInstructionSet('writing', directory)).rejects.toThrow(path);
});

it('reads no section for an empty selection', async () => {
  expect(await readInstructionSections([], bundledInstructionsDirectory)).toEqual([]);
});

it('puts the guides of the run into the coding section only', async () => {
  const texts = await instructionTexts(
    [{ kind: 'file', text: 'first set' }, { kind: 'coding' }, { kind: 'file', text: 'last set' }],
    guideRuns(() => Promise.resolve(brokenSnapshot)),
  );

  expect(texts).toEqual(['first set', codingSetText(brokenSnapshot), 'last set']);
});

it('tells the manager to read each item state from its own source', async () => {
  const workflow = await readInstructionSet('workflow', bundledInstructionsDirectory);
  const collapsed = workflow.replaceAll(/\s+/gu, ' ');

  expect(collapsed).toContain(
    "Before you act on or report a set of items, read each item's current state from the system that owns it: repository metadata for archived state, open PRs for finished work, and live terminals for running work.",
  );
});

it('keeps the workflow rules in the default sets every session loads', () => {
  expect(defaultInstructionSetNames).toContain('workflow');
});

it('tells the lead to check its checkout before a batch', async () => {
  const workflow = await readInstructionSet('workflow', bundledInstructionsDirectory);
  const collapsed = workflow.replaceAll(/\s+/gu, ' ');

  expect(collapsed).toContain(
    "Before you start a batch, run `hc ls --json`. A listed terminal whose `cwd` is your checkout or inside it and whose `parent` is set is a worker. Two sessions in one checkout change each other's files. A worker whose parent session died keeps its `parent` address, so it stays listed. When a row lacks `cwd`, `parent`, or an object `status`, run `hc get <t> --json` on that terminal before you decide. Wait for that worker to finish, or ask the user before you stop it. Do not start the batch while a worker runs in your checkout.",
  );
});

it('tells the lead to read a dead session diff before taking its commits', async () => {
  const workflow = await readInstructionSet('workflow', bundledInstructionsDirectory);
  const collapsed = workflow.replaceAll(/\s+/gu, ' ');

  expect(collapsed).toContain(
    "Before you take a dead session's commits, list the commits on the branch since its base with `git log --oneline <base>..HEAD`. The stack check or the pull request reports `<base>`. Read the diff of every commit with `git show <commit>`. Take only the changes the ticket asks for. A commit can carry unasked-for lines beside a real fix, such as a queue the ticket never asked for. Never take the commits wholesale.",
  );
});

it('does not read the guides for sections without the coding set', async () => {
  const texts = await instructionTexts(
    [{ kind: 'file', text: 'only set' }],
    guideRuns(() => Promise.reject(new Error('the guides must not be read'))),
  );

  expect(texts).toEqual(['only set']);
});
