import { expect, it } from 'vitest';

import { blocks, nestedScript, wrapperRows } from '../../../tests/bashGuardCommands.js';
import { decideDetachedOutput } from './detachedOutputDecision.js';

it.each<{ name: string; command: string; blocked: boolean }>([
  ...wrapperRows,
  {
    name: 'a detached script behind an env split string',
    command: `env -S "sh -c 'cmd 2>/dev/null'" &`,
    blocked: true,
  },
  {
    name: 'a detached setsid behind an env split string',
    command: `env -S 'setsid -f cmd' 2>/dev/null`,
    blocked: true,
  },
  {
    name: 'a detached script behind an env value that depends on the environment',
    command: `env -S "\${SHELL} -c 'cmd 2>/dev/null'" &`,
    blocked: true,
  },
  {
    name: 'a setsid command that discards stderr',
    command: 'setsid cmd 2>/dev/null &',
    blocked: true,
  },
  {
    name: 'a setsid fork that discards stderr without a background separator',
    command: 'setsid -f cmd 2>/dev/null',
    blocked: true,
  },
  {
    name: 'a setsid fork that logs stderr',
    command: 'setsid -f cmd 2>/tmp/x.log',
    blocked: false,
  },
  {
    name: 'a setsid without fork that discards stderr',
    command: 'setsid cmd 2>/dev/null',
    blocked: false,
  },
  {
    name: 'a setsid long options before fork that discards stderr',
    command: 'setsid --ctty --fork cmd 2>/dev/null',
    blocked: true,
  },
  {
    name: 'a setsid short options before fork that discards stderr',
    command: 'setsid -c -f cmd 2>/dev/null',
    blocked: true,
  },
  {
    name: 'a setsid fork that waits with a short flag and discards stderr',
    command: 'setsid -f -w false 2>/dev/null',
    blocked: false,
  },
  {
    name: 'a setsid long wait before fork that discards stderr',
    command: 'setsid --wait -f false 2>/dev/null',
    blocked: false,
  },
  {
    name: 'a setsid fork and wait cluster that discards stderr',
    command: 'setsid -fw false 2>/dev/null',
    blocked: false,
  },
  {
    name: 'a setsid ctty fork and wait cluster that discards stderr',
    command: 'setsid -cfw false 2>/dev/null',
    blocked: false,
  },
  {
    name: 'a setsid wait prefix after a long fork that discards stderr',
    command: 'setsid --fork --wa false 2>/dev/null',
    blocked: false,
  },
  {
    name: 'a setsid one-letter fork prefix that discards stderr',
    command: 'setsid --f false 2>/dev/null',
    blocked: true,
  },
  {
    name: 'a setsid two-letter fork prefix that discards stderr',
    command: 'setsid --fo false 2>/dev/null',
    blocked: true,
  },
  {
    name: 'a setsid three-letter fork prefix that discards stderr',
    command: 'setsid --for false 2>/dev/null',
    blocked: true,
  },
  {
    name: 'a setsid two-letter fork prefix before a long wait that discards stderr',
    command: 'setsid --fo --wait false 2>/dev/null',
    blocked: false,
  },
  {
    name: 'a setsid three-letter fork prefix before a two-letter wait prefix that discards stderr',
    command: 'setsid --for --wa false 2>/dev/null',
    blocked: false,
  },
  {
    name: 'a setsid fork of a failing command that discards stderr',
    command: 'setsid -f false 2>/dev/null',
    blocked: true,
  },
  {
    name: 'a backgrounded setsid fork that discards stderr',
    command: 'setsid -f false 2>/dev/null &',
    blocked: true,
  },
  {
    name: 'a backgrounded setsid fork that waits and discards stderr',
    command: 'setsid -f -w false 2>/dev/null &',
    blocked: true,
  },
  {
    name: 'a setsid wait cluster with an unknown letter that discards stderr',
    command: 'setsid -fwx false 2>/dev/null',
    blocked: true,
  },
  {
    name: 'a command lookup of an env value that depends on the environment',
    command: `command -v env -S \${SHELL}`,
    blocked: false,
  },
  {
    name: 'a detached script behind a sudo login class',
    command: "sudo -c staff sh -c 'cmd 2>/dev/null' &",
    blocked: true,
  },
  {
    name: 'a detached script behind a sudo long login class',
    command: "sudo --login-class staff sh -c 'cmd 2>/dev/null' &",
    blocked: true,
  },
  {
    name: 'a detached script behind a sudo auth type',
    command: "sudo -a pam sh -c 'cmd 2>/dev/null' &",
    blocked: true,
  },
  {
    name: 'a detached script behind a sudo long auth type',
    command: "sudo --auth-type pam sh -c 'cmd 2>/dev/null' &",
    blocked: true,
  },
  {
    name: 'a detached script behind a doas auth type',
    command: "doas -a style sh -c 'cmd 2>/dev/null' &",
    blocked: true,
  },
  {
    name: 'a detached flock script option before the lock file',
    command: "flock -c 'cmd 2>/dev/null' /tmp/lock &",
    blocked: true,
  },
  {
    name: 'a detached flock script option after the lock file',
    command: "flock /tmp/lock -c 'cmd 2>/dev/null' &",
    blocked: true,
  },
  {
    name: 'a detached watch script',
    command: "watch -n 1 'cmd 2>/dev/null' &",
    blocked: true,
  },
  {
    name: 'a detached script behind an if keyword',
    command: "if sh -c 'cmd 2>/dev/null'; then echo ok; fi &",
    blocked: true,
  },
  {
    name: 'a detached script behind a brace keyword',
    command: "{ sh -c 'cmd 2>/dev/null'; } &",
    blocked: true,
  },
  {
    name: 'a command lookup of a shell',
    command: "command -v sh -c 'cmd 2>/dev/null' &",
    blocked: false,
  },
  {
    name: 'a command lookup of an env split value that depends on the environment',
    command: `command -v env -S \${SHELL} 2>/dev/null`,
    blocked: false,
  },
  {
    name: 'a setsid fork before a command lookup that discards stderr',
    command: 'setsid -f command -v env 2>/dev/null',
    blocked: true,
  },
  {
    name: 'a command lookup that only names a setsid fork',
    command: 'command -v setsid -f 2>/dev/null',
    blocked: false,
  },
  {
    name: 'a detached flock script given inline',
    command: "flock --command='cmd 2>/dev/null' /tmp/lock &",
    blocked: true,
  },
  {
    name: 'a detached flock script after the lock file and its options',
    command: "flock /tmp/lock -w 5 -c 'cmd 2>/dev/null' &",
    blocked: true,
  },
  {
    name: 'a detached command flock runs after the lock file and its options',
    command: "flock /tmp/lock -w 5 sh -c 'cmd 2>/dev/null' &",
    blocked: true,
  },
])('decides $name', ({ command, blocked }) => {
  expect(blocks(command)).toBe(blocked);
});

it('names an env value that depends on the environment instead of the depth budget', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: `env -S "\${SHELL} -c 'make'"`,
  });

  expect(decision?.block).toBe(true);
  expect(decision?.reason).toContain('depends on the environment');
  expect(decision?.reason).not.toContain('nests scripts deeper');
});

it('names an env value that depends on the environment on a detached command', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: `env -S "\${SHELL} -c 'cmd 2>/dev/null'" &`,
  });

  expect(decision?.block).toBe(true);
  expect(decision?.reason).toContain('depends on the environment');
});

it('prefers an env value that depends on the environment over a deeper script chain', () => {
  const decision = decideDetachedOutput({
    toolName: 'bash',
    command: `${nestedScript(6)}; env -S "\${SHELL} -c 'make'"`,
  });

  expect(decision?.block).toBe(true);
  expect(decision?.reason).toContain('depends on the environment');
});
