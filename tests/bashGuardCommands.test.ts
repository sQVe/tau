import { expect, it } from 'vitest';

import {
  scriptFileReason,
  unreadableOptionReason,
} from '../src/extensions/bashGuard/detachedOutputDecision.js';
import { blockedOutputReason } from './bashGuardCommands.js';

it('accepts only a reason the guard itself produces', () => {
  expect(
    blockedOutputReason({ block: true, reason: 'write a log such as /tmp/<name>.log first' }),
  ).toBeUndefined();
});

it('accepts the script file reason of the guard', () => {
  expect(blockedOutputReason({ block: true, reason: scriptFileReason })).toBe(scriptFileReason);
});

it('accepts the unreadable option reason of the guard', () => {
  expect(blockedOutputReason({ block: true, reason: unreadableOptionReason })).toBe(
    unreadableOptionReason,
  );
});
