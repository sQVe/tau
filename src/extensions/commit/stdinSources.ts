import type { ShellCommand } from '../../shell/shell.js';
import { expandsAnywhere } from '../../shell/shellExpansion.js';
import { streamsOf, targetOf, terminal } from '../../shell/shellStreams.js';

export type StdinPart =
  | { readonly kind: 'file'; readonly path: string }
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'boundary' };

export type StdinSources =
  | { readonly kind: 'stream'; readonly parts: StdinPart[] }
  | { readonly kind: 'unreadable' };

export interface StdinProgram {
  readonly name: string;
  readonly operands: readonly string[];
}

interface GroupSpan {
  readonly start: number;
  readonly end: number;
}

type Operand = { readonly kind: 'file'; readonly path: string } | { readonly kind: 'stdin' };

type Step =
  | { readonly kind: 'command'; readonly index: number }
  | { readonly kind: 'producer'; readonly index: number }
  | { readonly kind: 'operand'; readonly producer: number; readonly operand: Operand }
  | { readonly kind: 'leave'; readonly index: number };

interface Walk {
  readonly commands: readonly ShellCommand[];
  readonly programOf: (command: ShellCommand) => StdinProgram | undefined;
  // A stream is consumed, so a command's stdin is read once even when the pipeline names it again.
  readonly readers: Set<number>;
  // A producer's output is emitted once even when several consumers read the same pipe.
  readonly producers: Set<number>;
  // The commands whose producers are still being walked, so a pipe cycle fails closed.
  readonly active: Set<number>;
  readonly parts: StdinPart[];
  unreadable: boolean;
}

const unreadable: StdinSources = { kind: 'unreadable' };

const streamOf = (...parts: StdinPart[]): StdinSources => ({ kind: 'stream', parts });

const filePart = (path: string): StdinPart => ({ kind: 'file', path });

const fileSources = (path: string): StdinSources =>
  expandsAnywhere(path) ? unreadable : streamOf(filePart(path));

// A text target is a heredoc or here-string, which is shell code. A readable file is a file, and a
// write-only or closed descriptor carries nothing. A kind this resolver does not name fails closed.
// A terminal target reads the pipe from the producers.
const ownSourcesOf = (command: ShellCommand): StdinSources | 'pipe' => {
  const stdin = targetOf(streamsOf(command, new Map([[0, terminal]])), 0);

  if (stdin.kind === 'text') {
    return streamOf({ kind: 'text', text: stdin.text });
  }

  if (stdin.kind === 'file') {
    return stdin.access === 'writeOnly' ? streamOf() : fileSources(stdin.path);
  }

  if (stdin.kind === 'terminal') {
    return 'pipe';
  }

  return stdin.kind === 'closed' ? streamOf() : unreadable;
};

const directProducers = (commands: readonly ShellCommand[], index: number): number[] =>
  commands.flatMap((command, producerIndex) =>
    command.pipeTarget === index ? [producerIndex] : [],
  );

// The groups that enclose the command, innermost first, from the closers that follow it.
const enclosingGroupsOf = (commands: readonly ShellCommand[], index: number): GroupSpan[] => {
  const groups: GroupSpan[] = [];

  for (const [closingIndex, command] of commands.entries()) {
    const start = command.group;

    if (start !== undefined && start <= index && index < closingIndex) {
      groups.push({ start, end: closingIndex });
    }
  }

  return groups.toSorted((left, right) => right.start - left.start);
};

const writesInto = (command: ShellCommand, group: GroupSpan): boolean => {
  const target = command.pipeTarget;

  return target !== undefined && group.start <= target && target < group.end;
};

// Every command before the group feeds the group's pipe when it writes into the group, so a shell
// anywhere inside the group reads that pipe.
const groupProducers = (commands: readonly ShellCommand[], group: GroupSpan): number[] =>
  commands.flatMap((command, producerIndex) =>
    producerIndex < group.start && writesInto(command, group) ? [producerIndex] : [],
  );

const producersOf = (commands: readonly ShellCommand[], index: number): number[] => {
  const direct = directProducers(commands, index);

  if (direct.length > 0) {
    return direct;
  }

  for (const group of enclosingGroupsOf(commands, index)) {
    const producers = groupProducers(commands, group);

    if (producers.length > 0) {
      return producers;
    }
  }

  return [];
};

// Before `--`, a word that starts with `-` and is longer than one character is an option. A lone `-`
// is the stdin operand wherever it sits.
const catOperandsOf = (operands: readonly string[]): Operand[] => {
  const parts: Operand[] = [];
  let optionsEnded = false;

  for (const word of operands) {
    if (!optionsEnded && word === '--') {
      optionsEnded = true;

      continue;
    }

    if (!optionsEnded && word.startsWith('-') && word.length > 1) {
      continue;
    }

    const operand: Operand = word === '-' ? { kind: 'stdin' } : { kind: 'file', path: word };

    parts.push(operand);
  }

  return parts;
};

const emitSources = (walk: Walk, sources: StdinSources): void => {
  if (sources.kind === 'unreadable') {
    walk.unreadable = true;

    return;
  }

  walk.parts.push(...sources.parts);
};

const visitCommand = (walk: Walk, steps: Step[], index: number): void => {
  if (walk.active.has(index)) {
    walk.unreadable = true;

    return;
  }

  const command = walk.commands[index];

  if (command === undefined) {
    walk.unreadable = true;

    return;
  }

  if (walk.readers.has(index)) {
    return;
  }

  walk.readers.add(index);

  const own = ownSourcesOf(command);

  if (own !== 'pipe') {
    emitSources(walk, own);

    return;
  }

  walk.active.add(index);
  steps.push({ kind: 'leave', index });

  for (const producer of producersOf(walk.commands, index).toReversed()) {
    steps.push({ kind: 'producer', index: producer });
  }
};

const visitProducer = (walk: Walk, steps: Step[], index: number): void => {
  if (walk.producers.has(index)) {
    return;
  }

  walk.producers.add(index);

  const command = walk.commands[index];
  const program = command === undefined ? undefined : walk.programOf(command);

  if (program === undefined) {
    return;
  }

  if (program.name === 'tee') {
    steps.push({ kind: 'command', index });

    return;
  }

  if (program.name !== 'cat') {
    // The guard cannot read this producer's output, so it ends the current script. A boundary
    // before any part separates nothing.
    if (walk.parts.length > 0) {
      walk.parts.push({ kind: 'boundary' });
    }

    return;
  }

  const operands = catOperandsOf(program.operands);

  if (operands.length === 0) {
    steps.push({ kind: 'command', index });

    return;
  }

  for (const operand of operands.toReversed()) {
    steps.push({ kind: 'operand', producer: index, operand });
  }
};

const visitOperand = (walk: Walk, steps: Step[], producer: number, operand: Operand): void => {
  if (operand.kind === 'file') {
    emitSources(walk, fileSources(operand.path));

    return;
  }

  steps.push({ kind: 'command', index: producer });
};

const runStep = (walk: Walk, steps: Step[], step: Step): void => {
  if (step.kind === 'command') {
    visitCommand(walk, steps, step.index);

    return;
  }

  if (step.kind === 'producer') {
    visitProducer(walk, steps, step.index);

    return;
  }

  if (step.kind === 'operand') {
    visitOperand(walk, steps, step.producer, step.operand);

    return;
  }

  walk.active.delete(step.index);
};

const walkSources = (
  commands: readonly ShellCommand[],
  index: number,
  programOf: (command: ShellCommand) => StdinProgram | undefined,
): StdinSources => {
  const walk: Walk = {
    commands,
    programOf,
    readers: new Set(),
    producers: new Set(),
    active: new Set(),
    parts: [],
    unreadable: false,
  };

  const steps: Step[] = [{ kind: 'command', index }];
  let step = steps.pop();

  while (step !== undefined) {
    runStep(walk, steps, step);
    step = steps.pop();
  }

  if (walk.unreadable) {
    return unreadable;
  }

  return { kind: 'stream', parts: walk.parts };
};

export const stdinSourcesOf = (
  commands: readonly ShellCommand[],
  index: number,
  programOf: (command: ShellCommand) => StdinProgram | undefined,
): StdinSources => walkSources(commands, index, programOf);
