import { vi } from 'vitest';

import { sessionContext } from '../../../../tests/architectSessionContext.js';
import { createTemporaryRepository } from '../../../../tests/gitRepository.js';
import type { HcFake } from '../../../../tests/hcFake.js';
import type { HcRuntime } from '../../../hc/hc.js';
import { createAnswerTracker } from '../answer.js';
import { createAskAdmissions } from '../ask/askAcceptance.js';
import { createHeldLockToken, startArchitectSession } from '../session.js';
import type { ArchitectSession, EndArchitectOptions } from '../session.js';
import type { ShutdownReason } from '../shutdownDecision.js';

export const hcRuntime = (hc: HcFake): HcRuntime => ({ ...hc, cwd: process.cwd() });

export const endOptions = (reason: ShutdownReason = 'quit'): EndArchitectOptions => ({
  answers: createAnswerTracker(),
  admissions: createAskAdmissions(() => undefined),
  reason,
  sendEndNote: true,
});

export const stubArchitect = (cleanup: (cleanup: () => void) => void): void => {
  vi.stubEnv('TAU_ROLE', 'architect');
  vi.stubEnv('TAU_ARCHITECT_ASK', '');
  vi.stubEnv('TAU_ARCHITECT_CLAIM', '');
  vi.stubEnv('TAU_ARCHITECT_HANDOFF_ROOT', '');
  vi.stubEnv('HC_TERMINAL_ID', 't-architect');

  cleanup(() => {
    vi.unstubAllEnvs();
  });
};

export const visibleArchitect = async (
  cleanup: (cleanup: () => void) => void,
  leadTerminal = '',
): Promise<{ root: string; session: ArchitectSession }> => {
  stubArchitect(cleanup);
  vi.stubEnv('TAU_LEAD_TERMINAL', leadTerminal);

  const root = await createTemporaryRepository(cleanup);
  const { context } = sessionContext(root);
  const session = await startArchitectSession(context, createHeldLockToken());

  if (session === undefined) {
    throw new Error('The architect did not start.');
  }

  return { root, session };
};
