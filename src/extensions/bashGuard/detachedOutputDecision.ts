import { parseShell } from '../../shell/shell.js';
import type { ShellCommand, ShellInput, ShellRedirection } from '../../shell/shell.js';
import { shellNameOf, shellScriptOf } from '../../shell/shellScript.js';
import {
  detachesProcess,
  runsRedirectionsOnlyExec,
} from '../../wrapperAnalysis/wrapperAnalysis.js';
import {
  compoundScope,
  enclosingOf,
  innermostGroupOf,
  memberRangeWithFallbackOf,
  pipelineStdout,
} from './detachedScope.js';
import type { CompoundScope } from './detachedScope.js';
import {
  discardsStderr,
  isDescriptor,
  isDevNull,
  showsStderr,
  streamsOf,
} from './detachedStreams.js';
import type { StreamTarget, Streams } from './detachedStreams.js';

export interface DetachedOutputFacts {
  toolName: string;
  command: unknown;
}

interface BlockedDetachedOutput {
  block: true;
  reason: string;
}

export type DetachedOutputDecision = BlockedDetachedOutput | undefined;

// Whether a reader sees a compound's failure, whether a command inside it throws stderr away, and
// whether the command's own redirection does.
type Uninspectable =
  | 'none'
  | 'unparseable'
  | 'depth'
  | 'unreadable'
  | 'unreadableStdin'
  | 'unreadableFile';

interface CompoundFacts {
  readonly shows: boolean;
  readonly discards: boolean;
  readonly ownDiscards: boolean;
  // Why the guard cannot inspect the compound, or `none` when it can.
  readonly uninspectable: Uninspectable;
}

type CompoundFactsOf = (scope: CompoundScope, index: number, depth: number) => CompoundFacts;

type HiddenFailure =
  | 'hidden'
  | 'unreadable'
  | 'unreadableStdin'
  | 'unreadableFile'
  | 'unparseable'
  | 'unverifiable';

type CommandScript =
  | { readonly kind: 'none' }
  | { readonly kind: 'script'; readonly script: string }
  | { readonly kind: 'unreadable' }
  | { readonly kind: 'unreadableStdin' }
  | { readonly kind: 'file' };

const maximumDepth = 4;

const factsFor = (uninspectable: Uninspectable): CompoundFacts => ({
  shows: false,
  discards: false,
  ownDiscards: false,
  uninspectable,
});

const noFacts = factsFor('none');
const unparseableFacts = factsFor('unparseable');
const depthFacts = factsFor('depth');
const unreadableFacts = factsFor('unreadable');
const unreadableStdinFacts = factsFor('unreadableStdin');
const unreadableFileFacts = factsFor('unreadableFile');

// A compound reports its last command's exit status, so its last member with arguments decides
// whether a reader sees the failure. An earlier member's stderr is not judged, because a detached
// unit that logs its effect may still run a silent step before it. Any member that throws stderr
// away hides one. An empty member set falls back to the streams the compound inherits.
const membersFacts = (
  factsOf: CompoundFactsOf,
  scope: CompoundScope,
  closingIndex: number | undefined,
  depth: number,
): CompoundFacts => {
  const { start, end, fallbackStreams } = memberRangeWithFallbackOf(scope, closingIndex);
  let shows: boolean | undefined;
  let discards = false;
  let uninspectable: Uninspectable = 'none';

  for (let index = start; index < end; index += 1) {
    const member = factsOf(scope, index, depth + 1);
    const hasArguments = (scope.commands[index]?.arguments.length ?? 0) > 0;

    if (hasArguments) {
      shows = member.shows;
    }

    discards ||= member.discards || member.ownDiscards;

    if (uninspectable === 'none') {
      uninspectable = member.uninspectable;
    }
  }

  return {
    shows: shows ?? showsStderr(fallbackStreams),
    discards,
    ownDiscards: false,
    uninspectable,
  };
};

const scriptFacts = (
  factsOf: CompoundFactsOf,
  script: string,
  scriptInherited: Streams,
  depth: number,
): CompoundFacts => {
  const parsed = parseShell(script);

  // The parser cannot rule out a hidden failure in a script it does not understand.
  if (parsed.kind === 'unparseable') {
    return unparseableFacts;
  }

  if (parsed.kind === 'tooDeep') {
    return depthFacts;
  }

  const scope = compoundScope(parsed.commands, scriptInherited);

  return membersFacts(factsOf, scope, undefined, depth);
};

const descriptorOf = (input: ShellInput): number => Number(input.descriptor ?? 0);

const redirectsOwnStdin = (inputs: readonly ShellInput[]): boolean =>
  inputs.some((input) => descriptorOf(input) === 0);

// A duplicate names a slot only through the numeric form; `-` closes the descriptor instead.
const numericTargetOf = (target: string): number | undefined =>
  /^\d+$/u.test(target) ? Number(target) : undefined;

const heredocSlotOf = (
  input: ShellInput,
  index: number,
  slots: ReadonlyMap<number, number | undefined>,
): number | undefined => {
  if (input.kind === 'heredoc') {
    return index;
  }

  if (input.kind !== 'duplicate') {
    return undefined;
  }

  const target = numericTargetOf(input.target);

  return target === undefined ? undefined : slots.get(target);
};

// A duplicate copies the slot its target names at that point, so a heredoc that reaches descriptor 0
// through a copy still feeds the shell's script.
const stdinHeredocIndex = (inputs: readonly ShellInput[]): number | undefined => {
  const slots = new Map<number, number | undefined>();
  let stdin: number | undefined;

  for (const [index, input] of inputs.entries()) {
    const descriptor = descriptorOf(input);
    const slot = heredocSlotOf(input, index, slots);

    slots.set(descriptor, slot);

    if (descriptor === 0) {
      stdin = slot;
    }
  }

  return stdin;
};

// A heredoc body reaches its command in source order, so the body at the same position as the
// heredoc redirection feeds standard input.
const heredocBodyFor = (command: ShellCommand, index: number): string | undefined => {
  const position = command.inputs
    .slice(0, index + 1)
    .filter((input) => input.kind === 'heredoc').length;

  return command.heredocs[position - 1]?.body;
};

const scriptOfTarget = (target: StreamTarget | undefined): CommandScript => {
  if (target === undefined || target.kind === 'closed') {
    return { kind: 'none' };
  }

  if (target.kind === 'file') {
    return isDevNull(target.path) ? { kind: 'none' } : { kind: 'file' };
  }

  if (target.kind === 'text') {
    return { kind: 'script', script: target.text };
  }

  return { kind: 'unreadableStdin' };
};

const stdinScriptOf = (
  command: ShellCommand,
  streams: Streams,
  pipedStdin: boolean,
): CommandScript => {
  if (shellNameOf(command.arguments) === undefined) {
    return { kind: 'none' };
  }

  const heredocIndex = stdinHeredocIndex(command.inputs);

  if (heredocIndex !== undefined) {
    const body = heredocBodyFor(command, heredocIndex);

    return body === undefined ? { kind: 'unreadableStdin' } : { kind: 'script', script: body };
  }

  const hasOwnStdin = redirectsOwnStdin(command.inputs);

  if (!hasOwnStdin && pipedStdin) {
    return { kind: 'unreadableStdin' };
  }

  return scriptOfTarget(streams.get(0));
};

const scriptInherited = (command: ShellCommand, streams: Streams): Streams => {
  if (shellScriptOf(command.arguments).kind !== 'none') {
    return streams;
  }

  const inherited = new Map(streams);

  inherited.delete(0);

  return inherited;
};

const commandScriptOf = (
  command: ShellCommand,
  streams: Streams,
  pipedStdin: boolean,
): CommandScript => {
  const shellScript = shellScriptOf(command.arguments);

  if (shellScript.kind === 'unreadable') {
    return { kind: 'unreadable' };
  }

  if (shellScript.kind === 'file') {
    return { kind: 'file' };
  }

  return shellScript.kind === 'script'
    ? { kind: 'script', script: shellScript.script }
    : stdinScriptOf(command, streams, pipedStdin);
};

const uninspectableFailure = (kind: Uninspectable): HiddenFailure | undefined => {
  if (kind === 'unparseable') {
    return 'unparseable';
  }

  if (kind === 'unreadable') {
    return 'unreadable';
  }

  if (kind === 'unreadableStdin') {
    return 'unreadableStdin';
  }

  if (kind === 'unreadableFile') {
    return 'unreadableFile';
  }

  return kind === 'depth' ? 'unverifiable' : undefined;
};

// A command shows its failure when its own redirections, over the streams it inherits, end stderr in
// a visible file. A compound shows it when its last member with arguments does. A command that
// redirects anything but leaves stderr discarded hides the failure.
//
// Exceeding the budget fails closed: the compound is treated as discarding, because the parser
// cannot rule out a hidden failure. Group nesting consumes the same budget as script nesting.
const compoundFacts = (scope: CompoundScope, index: number, depth: number): CompoundFacts => {
  if (depth > maximumDepth) {
    return depthFacts;
  }

  const command = scope.commands[index];

  if (command === undefined) {
    return noFacts;
  }

  const pipeStdout = pipelineStdout(scope, index);
  const enclosing = enclosingOf(scope, index, pipeStdout);
  const own = streamsOf(command, enclosing);
  const ownDiscards = command.redirections.length > 0 && discardsStderr(own);
  const script = commandScriptOf(command, own, scope.pipedInputs.has(index));

  if (script.kind === 'unreadable') {
    return unreadableFacts;
  }

  if (script.kind === 'unreadableStdin') {
    return unreadableStdinFacts;
  }

  if (script.kind === 'file') {
    return unreadableFileFacts;
  }

  if (script.kind === 'script') {
    const nested = scriptFacts(compoundFacts, script.script, scriptInherited(command, own), depth);

    return {
      shows: nested.shows,
      discards: nested.discards,
      ownDiscards,
      uninspectable: nested.uninspectable,
    };
  }

  if (command.group !== undefined) {
    const nestedScope = compoundScope(scope.commands, enclosing, command.group);
    const nested = membersFacts(compoundFacts, nestedScope, index, depth);

    return {
      shows: nested.shows,
      discards: nested.discards,
      ownDiscards,
      uninspectable: nested.uninspectable,
    };
  }

  return { shows: showsStderr(own), discards: false, ownDiscards, uninspectable: 'none' };
};

// A backgrounded group is judged as a whole, so its members are not judged again. A command
// backgrounded inside a foreground group still carries its own hidden failure.
const insideBackgroundedGroup = (commands: readonly ShellCommand[], index: number): boolean =>
  innermostGroupOf(commands, index)?.closing.background === true;

const unreadableScriptFailure = (script: CommandScript): HiddenFailure | undefined => {
  if (script.kind === 'unreadable') {
    return 'unreadable';
  }

  if (script.kind === 'unreadableStdin') {
    return 'unreadableStdin';
  }

  return script.kind === 'file' ? 'unreadableFile' : undefined;
};

const hidesFailure = (
  scope: CompoundScope,
  index: number,
  depth: number,
  detached: boolean,
): HiddenFailure | undefined => {
  const command = scope.commands[index];

  if (command === undefined) {
    return undefined;
  }

  const detachedCommand = command.background || detached;

  if (!detachedCommand) {
    return undefined;
  }

  const pipeStdout = pipelineStdout(scope, index);
  const own = streamsOf(command, enclosingOf(scope, index, pipeStdout));
  const script = commandScriptOf(command, own, scope.pipedInputs.has(index));
  const scriptFailure = unreadableScriptFailure(script);

  if (scriptFailure !== undefined) {
    return scriptFailure;
  }

  const hasNestedCommand = script.kind === 'script' || command.group !== undefined;

  if (!hasNestedCommand) {
    return showsStderr(own) ? undefined : 'hidden';
  }

  const facts = compoundFacts(scope, index, depth);
  const hidden = !showsStderr(own) && !facts.shows;

  if (facts.discards || hidden) {
    return 'hidden';
  }

  return uninspectableFailure(facts.uninspectable);
};

// A command that only redirects runs no program, so it has no failure to hide unless one of its
// redirections can fail while stderr is discarded.
const redirectionCanFail = (redirection: ShellRedirection): boolean => {
  const { operator, target } = redirection;

  if (operator === '>&' || operator === '<&') {
    return !isDescriptor(target) && !isDevNull(target);
  }

  if (operator === '<<<') {
    return false;
  }

  return !isDevNull(target);
};

const someRedirectionCanFail = (command: ShellCommand): boolean =>
  command.redirections.some(redirectionCanFail);

// A command the parser creates at an opening parenthesis has no arguments and closes no group, so
// judging it would read the enclosing redirections as its own. A redirection-only command runs no
// program, so it has no failure to hide unless one of its redirections can fail.
const isJudgedCommand = (command: ShellCommand): boolean => {
  if (runsRedirectionsOnlyExec(command.arguments)) {
    return someRedirectionCanFail(command);
  }

  if (command.group !== undefined || command.arguments.length > 0) {
    return true;
  }

  return someRedirectionCanFail(command);
};

// A foreground command that runs a script still detaches the script's own backgrounded members.
// Past the budget the guard cannot inspect the deeper script, so it reports that it cannot tell.
const nestedScriptFailure = (
  scope: CompoundScope,
  index: number,
  depth: number,
  judge: (scope: CompoundScope, index: number, depth: number) => HiddenFailure | undefined,
): HiddenFailure | undefined => {
  const command = scope.commands[index];

  if (command === undefined) {
    return undefined;
  }

  const own = streamsOf(command, enclosingOf(scope, index, pipelineStdout(scope, index)));
  const script = commandScriptOf(command, own, scope.pipedInputs.has(index));
  const scriptFailure = unreadableScriptFailure(script);

  if (scriptFailure !== undefined) {
    return scriptFailure;
  }

  if (script.kind !== 'script') {
    return undefined;
  }

  if (depth > maximumDepth) {
    return 'unverifiable';
  }

  const parsed = parseShell(script.script);

  if (parsed.kind === 'tooDeep') {
    return 'unverifiable';
  }

  if (parsed.kind === 'unparseable') {
    return undefined;
  }

  const nested = compoundScope(parsed.commands, scriptInherited(command, own));

  for (let nestedIndex = 0; nestedIndex < parsed.commands.length; nestedIndex += 1) {
    const nestedFailure = judge(nested, nestedIndex, depth + 1);

    if (nestedFailure !== undefined) {
      return nestedFailure;
    }
  }

  return undefined;
};

const judgesHiddenFailure = (
  scope: CompoundScope,
  index: number,
  depth = 0,
): HiddenFailure | undefined => {
  const command = scope.commands[index];

  if (command === undefined || !isJudgedCommand(command)) {
    return undefined;
  }

  if (insideBackgroundedGroup(scope.commands, index)) {
    return undefined;
  }

  const detached = command.background || detachesProcess(command.arguments);
  const hidden = hidesFailure(scope, index, depth, detached);

  if (hidden !== undefined) {
    return hidden;
  }

  if (detached) {
    return undefined;
  }

  return nestedScriptFailure(scope, index, depth, judgesHiddenFailure);
};

export const blockReason =
  'This bash command detaches a process and discards or closes its stderr, so a failure would be hidden. Write the output to a log file, such as `> /tmp/<name>.log 2>&1`, record the command exit status in that log, then read it before reporting the effect.';

export const unverifiableReason =
  'This bash command nests scripts deeper than the guard can inspect, so a hidden failure cannot be ruled out. Run the inner command directly, or write its output to a log file such as `> /tmp/<name>.log 2>&1` and read it before reporting the effect.';

export const unparseableReason =
  'This bash command runs a script the guard cannot parse, so it cannot rule out a hidden failure. Run the inner command directly, or write its output to a log file such as `> /tmp/<name>.log 2>&1` and read it before reporting the effect.';

export const unreadableReason =
  'This bash command has an `env -S` value that depends on the environment, so the guard cannot tell whether it hides a failure. Write the value out in full, or write its output to a log file such as `> /tmp/<name>.log 2>&1` and read it before reporting the effect.';

export const unreadableStdinReason =
  'This bash command runs a shell whose script comes from a standard input the guard cannot read, so a hidden failure cannot be ruled out. Pass the script with `-c` instead; a log file does not clear this block.';

export const scriptFileReason =
  'This bash command runs a shell script file that the guard cannot inspect, so a hidden failure cannot be ruled out. Read the script and run its commands in this bash command instead; a log file does not clear this block.';

export const decideDetachedOutput = (facts: DetachedOutputFacts): DetachedOutputDecision => {
  if (facts.toolName !== 'bash' || typeof facts.command !== 'string') {
    return undefined;
  }

  const parsed = parseShell(facts.command);

  // The parser rejects only source that bash itself refuses to run, so an unreadable command cannot
  // hide a detached failure. Source that nests deeper than the parser inspects can.
  if (parsed.kind === 'tooDeep') {
    return { block: true, reason: unverifiableReason };
  }

  if (parsed.kind === 'unparseable') {
    return undefined;
  }

  const scope = compoundScope(parsed.commands, new Map());
  let failClosed: Exclude<HiddenFailure, 'hidden'> | undefined;

  for (let index = 0; index < parsed.commands.length; index += 1) {
    const failure = judgesHiddenFailure(scope, index);

    if (failure === 'hidden') {
      return { block: true, reason: blockReason };
    }

    if (failure !== undefined && failClosed !== 'unreadable') {
      failClosed = failure;
    }
  }

  if (failClosed === undefined) {
    return undefined;
  }

  const reasons: Readonly<Record<Exclude<HiddenFailure, 'hidden'>, string>> = {
    unreadable: unreadableReason,
    unreadableStdin: unreadableStdinReason,
    unreadableFile: scriptFileReason,
    unparseable: unparseableReason,
    unverifiable: unverifiableReason,
  };

  return { block: true, reason: reasons[failClosed] };
};
