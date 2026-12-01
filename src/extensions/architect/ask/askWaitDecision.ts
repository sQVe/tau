import type { HcWaitResult } from '../../../hc/hc.js';

export type AskWaitStep =
  | { kind: 'exited' }
  | { kind: 'timeout' }
  | { kind: 'waitAgain'; secondsLeft: number };

const millisecondsPerSecond = 1000;

export const askWaitStep = (
  result: HcWaitResult | undefined,
  now: number,
  deadline: number,
): AskWaitStep => {
  if (result?.ended === true && result.reason === 'exit') {
    return { kind: 'exited' };
  }

  if (result?.ended === false) {
    return { kind: 'timeout' };
  }

  const millisecondsLeft = deadline - now;

  if (millisecondsLeft <= 0) {
    return { kind: 'timeout' };
  }

  return {
    kind: 'waitAgain',
    secondsLeft: Math.ceil(millisecondsLeft / millisecondsPerSecond),
  };
};
