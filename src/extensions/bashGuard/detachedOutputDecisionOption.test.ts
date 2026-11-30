import { expect, it } from 'vitest';

import {
  decideDetachedOutput,
  unreadableOptionReason,
  unreadableReason,
} from './detachedOutputDecision.js';

const reasonOf = (command: string): string | undefined => {
  const decision = decideDetachedOutput({ toolName: 'bash', command });

  return decision?.reason;
};

it.each([`bash -\${X} f.sh &`, `bash -o\${EMPTY} errexit f.sh &`])(
  'reports an unreadable option word for %s',
  (command) => {
    expect(reasonOf(command)).toBe(unreadableOptionReason);
  },
);

it('reports an unreadable option word inside a detached script', () => {
  expect(reasonOf(`bash -c 'bash -\${X} f.sh' &`)).toBe(unreadableOptionReason);
});

it('keeps the first unreadable option reason when an env split value follows', () => {
  const command = `bash -\${X} f.sh & env -S "\${SHELL} -c 'cmd 2>/dev/null'" &`;

  expect(reasonOf(command)).toBe(unreadableOptionReason);
});

it('keeps the first env split reason when an unreadable option word follows', () => {
  const command = `env -S "\${SHELL} -c 'cmd 2>/dev/null'" & bash -\${X} f.sh &`;

  expect(reasonOf(command)).toBe(unreadableReason);
});

it('keeps the env -S reason for an unreadable split value', () => {
  expect(reasonOf(`env -S "\${SHELL} -c 'cmd 2>/dev/null'" &`)).toBe(unreadableReason);
});

it('keeps the unreadable option word block when stderr goes to a log file', () => {
  const command = `bash -\${X} f.sh > /tmp/x.log 2>&1 &`;
  const decision = decideDetachedOutput({ toolName: 'bash', command });

  expect(decision).toEqual({ block: true, reason: unreadableOptionReason });
  expect(decision?.reason).toContain('a log file does not clear this block');
});
