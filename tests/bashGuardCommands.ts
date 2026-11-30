import {
  blockReason,
  decideDetachedOutput,
  scriptFileReason,
  unparseableReason,
  unreadableOptionReason,
  unreadableReason,
  unreadableStdinReason,
  unverifiableReason,
} from '../src/extensions/bashGuard/detachedOutputDecision.js';
import { isRecord, text } from '../src/schema/schema.js';
import { quoteShellArgument } from '../src/shell/shell.js';

export const nohupClose =
  'nohup sh -c \'sleep 30; herdr-app do space.close --id sp527dd22aa065042833adf82c857c6cab --confirmed\' >/dev/null 2>&1 & echo "close scheduled"';

export const loggedClose =
  "setsid sh -c 'sleep 25; herdr-app do space.close --id sp527dd22aa065042833adf82c857c6cab --confirmed true > /tmp/tau-space-close.log 2>&1' </dev/null >/dev/null 2>&1 &";

// A chain of nested `bash -c` scripts, which the guard stops inspecting past its depth budget.
export const nestedScript = (depth: number): string =>
  depth === 0 ? 'true' : `bash -c ${quoteShellArgument(nestedScript(depth - 1))}`;

// Wraps a nested script chain in `outerDepth` foreground scripts, then backgrounds it.
export const nestedBackgroundedScript = (outerDepth: number, innerDepth: number): string => {
  let script = `bash -c ${quoteShellArgument(nestedScript(innerDepth))} &`;

  for (let level = 0; level < outerDepth; level += 1) {
    script = `bash -c ${quoteShellArgument(script)}`;
  }

  return script;
};

export const blocks = (command: string): boolean =>
  decideDetachedOutput({ toolName: 'bash', command })?.block === true;

// Each wrapper prefix runs the shell after it, so the guard must judge the same hidden failure.
const wrapperPrefixes: readonly (readonly [string, string])[] = [
  ['a timeout', 'timeout -k 1 5'],
  ['an env assignment', 'env FOO=1'],
  ['a leading assignment', 'FOO=1'],
  ['a negation', '!'],
  ['a doas user option', 'doas -u root'],
  ['a sudo chroot', 'sudo -R /newroot'],
  ['a time portability flag', 'time -p'],
  ['a nice adjustment', 'nice -n 5'],
  ['a stdbuf option', 'stdbuf -oL'],
  ['an xargs option', 'xargs -n 1'],
  ['a flock lock file', 'flock -w 5 /tmp/lock'],
  ['a chroot root', 'chroot /newroot'],
  ['a watch interval', 'watch -n 1'],
];

export const wrapperRows = wrapperPrefixes.map(([name, prefix]) => ({
  name: `a detached script behind ${name}`,
  command: `${prefix} sh -c 'cmd 2>/dev/null' &`,
  blocked: true,
}));

export const blockedOutputReason = (value: unknown): string | undefined => {
  if (!isRecord(value) || value['block'] !== true) {
    return undefined;
  }

  const reason = text(value['reason']);

  const guardReasons = new Set([
    blockReason,
    unreadableOptionReason,
    unreadableReason,
    unreadableStdinReason,
    unparseableReason,
    scriptFileReason,
    unverifiableReason,
  ]);

  return reason !== undefined && guardReasons.has(reason) ? reason : undefined;
};
