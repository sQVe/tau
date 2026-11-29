// Reads the command a shell word list runs, past its leading keywords, assignments, and wrappers.
// The tokenizer stays in shell.ts; this module owns only the wrapper tables and the command head.

import { splitEnvString, splitStringAt } from './envSplitString.js';

export interface CommandWords {
  readonly words: readonly string[];
  readonly lookup: boolean;
  // True when an `env -S` value depends on the environment, so the caller cannot know what runs.
  readonly unreadable: boolean;
}

export interface CommandStart {
  // The index of the word the shell runs as the command, or the word count when none follows.
  readonly index: number;
  readonly wrappers: readonly { readonly name: string; readonly index: number }[];
  // Only the wrappers before a lookup run; a later wrapper is only the name the lookup reports.
  readonly runningWrapperCount: number;
  readonly lookup: boolean;
}

type EnvSplit =
  | { readonly kind: 'split'; readonly words: readonly string[]; readonly end: number }
  | { readonly kind: 'unreadable' };

// A word an `env -S` value expands to, or the words before an `env` whose value cannot be resolved.
export interface ExpandedWords {
  readonly words: readonly string[];
  // True when an `env -S` value depends on the environment, so the caller cannot know what runs.
  readonly unreadable: boolean;
}

// The name a word runs, without its directory.
export const commandNameOf = (word: string): string => word.slice(word.lastIndexOf('/') + 1);

// A word that runs the command after it instead of being the command itself.
const commandKeywords: ReadonlySet<string> = new Set([
  '!',
  '{',
  'do',
  'elif',
  'else',
  'if',
  'then',
  'until',
  'while',
]);

// `coproc [NAME] command` runs the command that follows. Bash reads NAME only before a compound
// command; before a simple command the second word is already that command, as in `coproc hc send`.
const coprocOpeners: ReadonlySet<string> = new Set([
  '(',
  '((',
  '[[',
  '{',
  'case',
  'for',
  'if',
  'select',
  'until',
  'while',
]);

const coprocNamePattern = /^[A-Za-z_][A-Za-z0-9_]*$/u;

const afterCoproc = (words: readonly string[], index: number): number => {
  const name = words[index + 1] ?? '';
  const opener = words[index + 2] ?? '';
  const namesCommand = coprocNamePattern.test(name) && coprocOpeners.has(opener);

  return namesCommand ? index + 2 : index + 1;
};

// Each wrapper runs the command after its own options and fixed arguments. The set lists the
// options that take the next word as their value.
export const wrapperValueOptions: Readonly<Record<string, ReadonlySet<string>>> = {
  chroot: new Set(['--groups', '--userspec']),
  chrt: new Set(['-D', '-P', '-T', '--sched-deadline', '--sched-period', '--sched-runtime']),
  command: new Set(),
  doas: new Set(['-C', '-a', '-u']),
  env: new Set(['-C', '-P', '-S', '-u', '--chdir', '--path', '--split-string', '--unset']),
  exec: new Set(['-a']),
  flock: new Set(['-E', '-c', '-w', '--command', '--conflict-exit-code', '--timeout']),
  ionice: new Set([
    '-P',
    '-c',
    '-n',
    '-p',
    '-u',
    '--class',
    '--classdata',
    '--pgid',
    '--pid',
    '--uid',
  ]),
  nice: new Set(['-n', '--adjustment']),
  nohup: new Set(),
  setsid: new Set(),
  stdbuf: new Set(['-e', '-i', '-o', '--error', '--input', '--output']),
  taskset: new Set(['-c', '--cpu-list']),
  sudo: new Set([
    '-C',
    '-D',
    '-R',
    '-T',
    '-U',
    '-a',
    '-c',
    '-g',
    '-h',
    '-p',
    '-r',
    '-t',
    '-u',
    '--auth-type',
    '--chdir',
    '--chroot',
    '--close-from',
    '--command-timeout',
    '--group',
    '--host',
    '--login-class',
    '--other-user',
    '--prompt',
    '--role',
    '--type',
    '--user',
  ]),
  timeout: new Set(['-k', '-s', '--kill-after', '--signal']),
  unbuffer: new Set(),
  watch: new Set(['-n', '-q', '--equexit', '--interval']),
  xargs: new Set([
    '-E',
    '-I',
    '-J',
    '-L',
    '-P',
    '-R',
    '-S',
    '-a',
    '-d',
    '-n',
    '-s',
    '--arg-file',
    '--delimiter',
    '--eof',
    '--max-args',
    '--max-chars',
    '--max-lines',
    '--max-procs',
    '--process-slot-var',
    '--replace',
  ]),
};

// The fixed arguments a wrapper takes before the command it runs.
const wrapperArguments: Readonly<Record<string, number>> = {
  chroot: 1,
  chrt: 1,
  flock: 1,
  taskset: 1,
  timeout: 1,
};

// `taskset -c`/`--cpu-list` supplies the CPU list as the option value, so no mask operand follows.
// The option may carry its value attached (`-c0-3`, `--cpu-list=0-3`) or sit in a short cluster.
const hasTasksetCpuList = (option: string): boolean => {
  if (option === '--cpu-list' || option.startsWith('--cpu-list=')) {
    return true;
  }

  return option.startsWith('-') && !option.startsWith('--') && option.includes('c');
};

const fixedArgumentsOf = (name: string, options: readonly string[]): number => {
  if (name === 'taskset' && options.some(hasTasksetCpuList)) {
    return 0;
  }

  return wrapperArguments[name] ?? 0;
};

// The external `time` binary takes these value options. A bare `time` is the bash reserved word,
// which takes only `-p`, so the two forms need different option tables.
const externalTimeValueOptions: ReadonlySet<string> = new Set(['-f', '-o', '--format', '--output']);

export const emptyOptionValues: ReadonlySet<string> = new Set();
const assignmentPattern = /^[A-Za-z_][A-Za-z0-9_]*=/u;
// `command -v` and `command -V`, also combined with `-p`, describe the command instead of running
// it.
const lookupOptionPattern = /^-p*[vV][pvV]*$/u;

const namesInsteadOfRuns = (options: readonly string[]): boolean =>
  options.some((option) => lookupOptionPattern.test(option));

// The reserved word `time` takes only `-p`, and `--` ends its options. Any other dash word is the
// command it runs, so it must not be skipped as an option.
const afterReservedTime = (words: readonly string[], index: number): number => {
  let next = index + 1;

  while (words[next] === '-p') {
    next += 1;
  }

  return words[next] === '--' ? next + 1 : next;
};

// A short-option cluster can hold a value option after its first letter, as `-Eu root` does, and
// the value is either the rest of the word or the next one. Returns the index after the option.
const optionWordEnd = (
  words: readonly string[],
  index: number,
  valueOptions: ReadonlySet<string>,
): number => {
  const word = words[index] ?? '';

  if (valueOptions.has(word)) {
    return index + 2;
  }

  if (word.startsWith('--')) {
    return index + 1;
  }

  const letters = word.slice(1);

  for (let position = 0; position < letters.length; position += 1) {
    if (!valueOptions.has(`-${letters[position] ?? ''}`)) {
      continue;
    }

    return position === letters.length - 1 ? index + 2 : index + 1;
  }

  return index + 1;
};

export const optionEnd = (
  words: readonly string[],
  start: number,
  valueOptions: ReadonlySet<string>,
): number => {
  let index = start;

  while (index < words.length) {
    const word = words[index] ?? '';

    if (word === '--') {
      return index + 1;
    }

    if (!word.startsWith('-')) {
      return index;
    }

    index = optionWordEnd(words, index, valueOptions);
  }

  return index;
};

// Advances past leading keywords, assignments, and a reserved `time` word with its flags. A
// compound opener or closer counts as leading when the caller asks for it, so a compound nested in
// the same command opens at its own word.
export const afterLeadingWords = (
  words: readonly string[],
  start: number,
  reservedTime: boolean,
  isLeading: (word: string) => boolean = () => false,
): number => {
  let index = start;

  while (index < words.length) {
    const word = words[index] ?? '';

    if (commandKeywords.has(word) || assignmentPattern.test(word) || isLeading(word)) {
      index += 1;
    } else if (reservedTime && word === 'time') {
      index = afterReservedTime(words, index);
    } else {
      return index;
    }
  }

  return index;
};

// A wrapper's options may sit before or after its fixed operands, as in
// `flock /tmp/lock -w 5 sh -c ...`. The command it runs starts after both.
const afterWrapper = (
  words: readonly string[],
  afterOptions: number,
  valueOptions: ReadonlySet<string>,
  fixedArguments: number,
): number => {
  if (fixedArguments === 0) {
    return afterOptions;
  }

  return optionEnd(words, afterOptions + fixedArguments, valueOptions);
};

// A wrapper's options differ by name. A `time` wrapper is the external binary, because commandStart
// handles the bare reserved word before it reads this table.
const wrapperValueOptionsOf = (word: string): ReadonlySet<string> | undefined => {
  const name = commandNameOf(word);

  if (name === 'time') {
    return externalTimeValueOptions;
  }

  return Object.hasOwn(wrapperValueOptions, name) ? wrapperValueOptions[name] : undefined;
};

// Walks the leading assignments, keywords, and wrappers to the command they run.
export const commandStart = (words: readonly string[]): CommandStart => {
  const wrappers: { name: string; index: number }[] = [];
  let index = 0;
  let lookup = false;
  let runningWrapperCount = 0;

  while (index < words.length) {
    const word = words[index] ?? '';
    const name = commandNameOf(word);
    const valueOptions = wrapperValueOptionsOf(word);
    // A bare `time` is the reserved word only before any wrapper. After one it is the external
    // binary, whose own options the wrapper table below reads.
    const afterLeading = afterLeadingWords(words, index, wrappers.length === 0);

    if (word === 'coproc') {
      index = afterCoproc(words, index);
    } else if (afterLeading !== index) {
      index = afterLeading;
    } else if (valueOptions === undefined) {
      break;
    } else {
      const afterOptions = optionEnd(words, index + 1, valueOptions);
      const options = words.slice(index + 1, afterOptions);
      const namesCommand = name === 'command' && namesInsteadOfRuns(options);

      // A wrapper after this one is the name the lookup reports, not a program that runs.
      if (namesCommand && !lookup) {
        lookup = true;
        runningWrapperCount = wrappers.length + 1;
      }

      wrappers.push({ name, index });
      index = afterWrapper(words, afterOptions, valueOptions, fixedArgumentsOf(name, options));
    }
  }

  if (!lookup) {
    runningWrapperCount = wrappers.length;
  }

  return { index: Math.min(index, words.length), wrappers, runningWrapperCount, lookup };
};

// Finds an `env` split string among its options. The scan stops at `--` or at the first operand,
// because `env` stops reading options there.
const envSplitString = (words: readonly string[], start: number): EnvSplit | undefined => {
  const envValueOptions = wrapperValueOptions.env ?? emptyOptionValues;
  let index = start;

  while (index < words.length) {
    const word = words[index] ?? '';
    const split = splitStringAt(words, index, envValueOptions);

    if (split !== undefined) {
      const parsed = splitEnvString(split.value);

      if (parsed.kind === 'unreadable') {
        return { kind: 'unreadable' };
      }

      return parsed.kind === 'words'
        ? { kind: 'split', words: parsed.words, end: split.end }
        : { kind: 'split', words: [], end: split.end };
    }

    if (word === '--' || !word.startsWith('-')) {
      return undefined;
    }

    index = optionWordEnd(words, index, envValueOptions);
  }

  return undefined;
};

// Only an `env` that runs the command may split its value. An `env` word after the command is an
// ordinary argument, which the shell passes on unsplit. A split value may itself start with an
// `env` wrapper, so the first split string is expanded and the result is read again.
const envSplitIn = (words: readonly string[]): { index: number; split: EnvSplit } | undefined => {
  for (const { name, index } of commandStart(words).wrappers) {
    if (name !== 'env') {
      continue;
    }

    const split = envSplitString(words, index + 1);

    if (split !== undefined) {
      return { index, split };
    }
  }

  return undefined;
};

// Every pass consumes a word that contains whitespace, or shortens the list, so the loop ends. An
// unreadable split string drops the `env` command and everything after it, so the caller sees no
// command and must fail closed on `unreadable`.
export const withEnvSplitStrings = (words: readonly string[]): ExpandedWords => {
  let result = [...words];

  for (;;) {
    const found = envSplitIn(result);

    if (found === undefined) {
      return { words: result, unreadable: false };
    }

    if (found.split.kind === 'unreadable') {
      return { words: result.slice(0, found.index), unreadable: true };
    }

    result = [
      ...result.slice(0, found.index + 1),
      ...found.split.words,
      ...result.slice(found.split.end),
    ];
  }
};

// `setsid -f` forks and exits at once, so the command it starts is detached even without a `&`.
// A wait flag makes setsid wait for that command and return its exit status instead.
// getopt_long accepts any unique prefix of `--fork`. setsid rejects a word that is not a prefix or
// that carries a value, so such a word never makes it fork.
const setsidForkLongOption = /^--f(?:o|or|ork)?$/u;
const setsidForkShortOption = /^-[A-Za-z]*f[A-Za-z]*$/u;

// getopt_long accepts any unique prefix of `--wait`. setsid rejects a short cluster with a letter
// outside its run flags, so such a cluster never makes it wait.
const setsidWaitLongOption = /^--w(?:a|ai|ait)?$/u;
const setsidWaitShortOption = /^-[cfw]*w[cfw]*$/u;

const isSetsidForkOption = (option: string): boolean =>
  setsidForkLongOption.test(option) || setsidForkShortOption.test(option);

const isSetsidWaitOption = (option: string): boolean =>
  setsidWaitLongOption.test(option) || setsidWaitShortOption.test(option);

const setsidDetaches = (options: readonly string[]): boolean =>
  options.some(isSetsidForkOption) && !options.some(isSetsidWaitOption);

export const detachesProcess = (words: readonly string[]): boolean => {
  const expanded = withEnvSplitStrings(words);
  const { lookup, runningWrapperCount, wrappers } = commandStart(expanded.words);

  const detaches = wrappers.slice(0, runningWrapperCount).some(({ name, index }) => {
    if (name !== 'setsid') {
      return false;
    }

    const afterOptions = optionEnd(expanded.words, index + 1, emptyOptionValues);
    const options = expanded.words.slice(index + 1, afterOptions);

    return setsidDetaches(options);
  });

  if (detaches) {
    return true;
  }

  // A lookup names a command instead of running it, so an unreadable value after it runs nothing.
  return expanded.unreadable && !lookup;
};

// The words a wrapper or keyword runs as a command. `lookup` is true when a `command -v` or
// `command -V` wrapper names a command instead of running it.
export const commandWords = (words: readonly string[]): CommandWords => {
  const expanded = withEnvSplitStrings(words);
  const { index, lookup } = commandStart(expanded.words);

  return {
    words: expanded.words.slice(index),
    lookup,
    unreadable: expanded.unreadable,
  };
};

// The shell builtins that run the command after them in the current shell. A wrapper such as `env`
// or `sudo` starts a child process instead, so the `exec` it runs does not change this shell.
const shellQualifierNames: ReadonlySet<string> = new Set(['builtin', 'command']);

// Whether the words run the shell's own `exec` with no command, so it changes the descriptors of
// the shell that runs it. Only a keyword, `time`, or a shell qualifier may sit before `exec`.
export const runsRedirectionsOnlyExec = (words: readonly string[]): boolean => {
  let index = 0;
  let afterQualifier = false;

  while (index < words.length) {
    const word = words[index] ?? '';
    const name = commandNameOf(word);
    // Bash reads a reserved word only in command position, so a qualifier such as `command` turns
    // the words after it into ordinary arguments.
    const afterLeading = afterQualifier ? index : afterLeadingWords(words, index, true);

    if (afterLeading !== index) {
      index = afterLeading;
    } else if (shellQualifierNames.has(name)) {
      const afterOptions = optionEnd(words, index + 1, emptyOptionValues);
      const options = words.slice(index + 1, afterOptions);

      if (namesInsteadOfRuns(options)) {
        return false;
      }

      index = afterOptions;
      afterQualifier = true;
    } else {
      break;
    }
  }

  const head = words[index];

  if (head === undefined || commandNameOf(head) !== 'exec') {
    return false;
  }

  const execOptions = wrapperValueOptions.exec ?? emptyOptionValues;

  return optionEnd(words, index + 1, execOptions) === words.length;
};
