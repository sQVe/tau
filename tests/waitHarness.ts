import { vi } from 'vitest';

export const sharedWaitMilliseconds = 20_000;

export const waitFor = async (
  condition: () => Promise<boolean> | boolean,
  waitingFor: string,
  deadline: number,
): Promise<void> => {
  try {
    await vi.waitFor(
      async () => {
        if (!(await condition())) {
          throw new Error(`Waiting for ${waitingFor}.`);
        }
      },
      { timeout: Math.max(deadline - Date.now(), 0), interval: 10 },
    );
  } catch (error) {
    throw new Error(`Timed out waiting for ${waitingFor}.`, { cause: error });
  }
};
