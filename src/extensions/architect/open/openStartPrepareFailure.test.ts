import { expect, it } from 'vitest';

import { openTool, requestFor } from '../fixtures/openHarness.js';
import { recordSession, setup } from '../fixtures/toolHarness.js';
import { openArchitect } from './open.js';

it('reports the preparation failure when the caller aborts during preparation', async ({
  onTestFinished: cleanup,
}) => {
  const { root, config } = await setup(cleanup);
  const { app, runtime } = openTool(root);
  const controller = new AbortController();
  const cancellation = new Error('cancelled during preparation');

  await recordSession(root);

  app.overrideOutput('ls', '{"spaces":[]}');

  const exec: typeof runtime.exec = async (command, commandArguments, options) => {
    const result = await runtime.exec(command, commandArguments, options);
    const readingLead = commandArguments[0] === 'get' && commandArguments.at(-1) === 't-lead';

    if (readingLead) {
      controller.abort(cancellation);
    }

    return result;
  };

  const failure = await openArchitect(
    requestFor(root, config.location, { ...runtime, exec, signal: controller.signal }),
  ).catch((error: unknown) => error);

  expect(failure).toBeInstanceOf(Error);

  expect((failure as Error).message).toBe('herdr-app shows no pane for the lead terminal t-lead.');

  expect((failure as Error).message).not.toBe('The open was cancelled.');
});
