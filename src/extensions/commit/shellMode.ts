import { matchingBrace, startsWithExpansion } from '../../shell/shellExpansion.js';
import { classifyShellOption, takesShellOptionValue } from '../../shell/shellOptions.js';
import type { ShellOptionWord, ShellStdinMode } from '../../shell/shellOptions.js';
import { isUnresolvedWord } from './unresolvedWords.js';

interface InlineMode {
  kind: 'inline';
  codes: string[];
}

interface FileMode {
  kind: 'file';
  names: string[];
  codes: string[];
  stdinMayBeCode: boolean;
}

interface StdinMode {
  kind: 'stdin';
  codes: string[];
}

interface UnreadableMode {
  kind: 'unreadable';
}

export type ShellMode = InlineMode | FileMode | StdinMode | UnreadableMode;

type ResolvedModeStep =
  | { readonly kind: 'mode'; readonly mode: InlineMode | StdinMode | UnreadableMode }
  | { readonly kind: 'file'; readonly names: string[] }
  | { readonly kind: 'skip'; readonly next: number };

type CodeOperand =
  | { readonly kind: 'code'; readonly code: string | undefined }
  | { readonly kind: 'unreadable' };

type UnresolvedStep =
  | { readonly kind: 'words'; readonly file: string | undefined; readonly codes: string[] }
  | { readonly kind: 'unreadable' };

interface Expansion {
  readonly end: number;
  readonly canBeEmpty: boolean;
}

type InlineCodeOption = Extract<ShellOptionWord, { readonly kind: 'inlineCode' }>;

type UnresolvedOptionResult = { readonly kind: 'ok' } | { readonly kind: 'unreadable' };

interface ModeState {
  stdin: ShellStdinMode;
}

interface FlattenedAlternatives {
  readonly truncated: boolean;
  readonly words: string[];
}

interface Codes {
  readonly seen: Set<string>;
  readonly values: string[];
}

export const isOptionWord = (word: string): boolean => word.startsWith('-') || word.startsWith('+');

// A brace expansion can start a word with an option when its first alternative does, as in
// `{-O,extglob}`.
const braceAlternatives = (word: string): string[] | undefined => {
  if (!word.startsWith('{')) {
    return undefined;
  }

  const close = matchingBrace(word, 0);

  if (close === undefined) {
    return undefined;
  }

  const alternatives: string[] = [];
  let depth = 0;
  let start = 1;
  let sawComma = false;

  for (let index = 1; index < close; index += 1) {
    const character = word[index];

    if (character === '{') {
      depth += 1;

      continue;
    }

    if (character === '}') {
      depth -= 1;

      continue;
    }

    if (character === ',' && depth === 0) {
      alternatives.push(word.slice(start, index));
      start = index + 1;
      sawComma = true;
    }
  }

  // Only a top-level comma splits a brace here, so a word with no top-level comma stays one word.
  // That misses a nested-only comma and a sequence such as `{1..3}`, which the shells still expand.
  if (!sawComma) {
    return undefined;
  }

  alternatives.push(word.slice(start, close));

  return alternatives;
};

export const maximumBraceDepth = 100;

// Flatten the first alternative while it is a brace that spans the whole item and has a top-level
// comma. The loop is iterative so a deeply nested word cannot overflow the stack.
const flattenedAlternatives = (word: string): FlattenedAlternatives => {
  let words = [word];

  for (let depth = 0; depth < maximumBraceDepth; depth += 1) {
    const first = words[0] ?? '';
    const alternatives = braceAlternatives(first);

    if (alternatives === undefined) {
      return { truncated: false, words };
    }

    const close = matchingBrace(first, 0) ?? first.length - 1;
    const suffix = first.slice(close + 1);

    if (suffix !== '') {
      const suffixed = alternatives.map((alternative) => alternative + suffix);

      return { truncated: true, words: [...suffixed, ...words.slice(1)] };
    }

    words = [...alternatives, ...words.slice(1)];
  }

  const first = words[0] ?? '';

  return { truncated: braceAlternatives(first) !== undefined, words };
};

const nameCharacters = /[A-Za-z_0-9]/u;

const specialParameters = new Set(['@', '*', '!', '-']);

const nonEmptyBracedBodies = new Set(['0', '?', '$']);

const bracedCanBeEmpty = (body: string): boolean =>
  !nonEmptyBracedBodies.has(body) && !body.startsWith('#');

const bracedExpansion = (word: string, start: number): Expansion | undefined => {
  const close = matchingBrace(word, start + 1);

  return close === undefined
    ? undefined
    : { end: close + 1, canBeEmpty: bracedCanBeEmpty(word.slice(start + 2, close)) };
};

const parenthesizedExpansion = (word: string, start: number): Expansion | undefined => {
  const close = word.indexOf(')', start + 2);

  return close === -1 ? undefined : { end: close + 1, canBeEmpty: true };
};

const nameExpansion = (word: string, start: number): Expansion => {
  const first = word[start + 1] ?? '';

  if (/[0-9]/u.test(first)) {
    return { end: start + 2, canBeEmpty: first !== '0' };
  }

  let index = start + 2;

  while (index < word.length && nameCharacters.test(word[index] ?? '')) {
    index += 1;
  }

  return { end: index, canBeEmpty: true };
};

const dollarExpansion = (word: string, start: number): Expansion | undefined => {
  const next = word[start + 1];

  if (next === '{') {
    return bracedExpansion(word, start);
  }

  if (next === '(') {
    return parenthesizedExpansion(word, start);
  }

  if (next !== undefined && nameCharacters.test(next)) {
    return nameExpansion(word, start);
  }

  if (next === '$') {
    return { end: start + 2, canBeEmpty: false };
  }

  return next !== undefined && specialParameters.has(next)
    ? { end: start + 2, canBeEmpty: true }
    : undefined;
};

// A word made only of expansions that may each expand to nothing can expand to no word, so the
// shell drops it and reads its code from standard input. Scan once from left to right; every step
// advances past the expansion it reads, so a long adversarial word stays linear.
const canExpandToNoWord = (word: string): boolean => {
  if (word === '') {
    return false;
  }

  let index = 0;
  let sawExpansion = false;

  while (index < word.length) {
    const character = word[index];

    if (character === '$') {
      const expansion = dollarExpansion(word, index);

      if (expansion === undefined || !expansion.canBeEmpty) {
        return false;
      }

      sawExpansion = true;
      index = expansion.end;

      continue;
    }

    if (character === '`') {
      const end = word.indexOf('`', index + 1);

      if (end === -1) {
        return false;
      }

      sawExpansion = true;
      index = end + 1;

      continue;
    }

    return false;
  }

  return sawExpansion;
};

// A brace still unflattened at the depth cap has an unknown first alternative, so it may be an
// option.
const isUnflattenedBrace = (word: string): boolean =>
  braceAlternatives(word) !== undefined && matchingBrace(word, 0) === word.length - 1;

const braceStartsWithModeOption = (word: string): boolean => {
  const first = flattenedAlternatives(word).words[0] ?? '';

  return isOptionWord(first) || startsWithExpansion(first) || isUnflattenedBrace(first);
};

const hasExpansionPrefix = (word: string): boolean =>
  startsWithExpansion(word) || braceStartsWithModeOption(word);

// Only a word whose text could expand to an option can be a mode option. Any other unresolved
// word is a file operand, so the words after it and the standard input are data.
const isModeOptionWord = (word: string): boolean => isOptionWord(word) || hasExpansionPrefix(word);

const namesMayBeCode = (names: string[]): boolean => names.some(isModeOptionWord);

const emptyCodes = (): Codes => ({ seen: new Set<string>(), values: [] });

const stdinMode = (codes: readonly string[]): StdinMode => ({
  kind: 'stdin',
  codes: [...codes],
});

const addCodes = (codes: Codes, next: readonly string[]): void => {
  if (next.length === 0) {
    return;
  }

  for (const code of next) {
    if (codes.seen.has(code)) {
      continue;
    }

    codes.seen.add(code);
    codes.values.push(code);
  }
};

const copyCodes = (codes: Codes, extra: readonly string[]): Codes => {
  const copy = emptyCodes();

  addCodes(copy, codes.values);
  addCodes(copy, extra);

  return copy;
};

const fileMode = (
  names: string[],
  codes: readonly string[],
  stdinMayBeCode: boolean,
): FileMode => ({
  kind: 'file',
  names,
  codes: [...codes],
  stdinMayBeCode,
});

const codeOperand = (words: string[], start: number): CodeOperand => {
  let index = start;

  while (index < words.length) {
    const word = words[index] ?? '';

    // Bash, sh, and zsh treat `--` and a lone `-` as the end of the options, so the next word is the
    // code even when it looks like an option.
    if (word === '--' || word === '-') {
      return { kind: 'code', code: words[index + 1] };
    }

    if (classifyShellOption(word).kind === 'unreadable') {
      return { kind: 'unreadable' };
    }

    if (takesShellOptionValue(word)) {
      index += 2;

      continue;
    }

    if (isOptionWord(word)) {
      index += 1;

      continue;
    }

    return { kind: 'code', code: word };
  }

  return { kind: 'code', code: undefined };
};

const inlineModeStep = (
  words: string[],
  index: number,
  codes: Codes,
  option: InlineCodeOption,
): ResolvedModeStep => {
  const start = index + (option.takesValue ? 2 : 1);

  const operand =
    option.attached === undefined
      ? codeOperand(words, start)
      : ({ kind: 'code', code: option.attached } satisfies CodeOperand);

  if (operand.kind === 'unreadable') {
    return { kind: 'mode', mode: { kind: 'unreadable' } };
  }

  const nextCodes = operand.code === undefined ? codes : copyCodes(codes, [operand.code]);

  return { kind: 'mode', mode: { kind: 'inline', codes: nextCodes.values } };
};

const resolvedModeStep = (
  words: string[],
  index: number,
  codes: Codes,
  state: ModeState,
): ResolvedModeStep => {
  const word = words[index] ?? '';
  const option = classifyShellOption(word);

  if (option.kind === 'unreadable') {
    return { kind: 'mode', mode: { kind: 'unreadable' } };
  }

  if (option.kind === 'inlineCode') {
    return inlineModeStep(words, index, codes, option);
  }

  if (option.kind === 'stdin') {
    state.stdin = option.mode;
  }

  // After `-s`, a word that is not an option is a positional argument, so the shell still reads
  // its code from standard input.
  if (state.stdin === 'on' && !isOptionWord(word)) {
    return { kind: 'mode', mode: stdinMode(codes.values) };
  }

  if (takesShellOptionValue(word)) {
    return { kind: 'skip', next: index + 2 };
  }

  if (!isOptionWord(word)) {
    return { kind: 'file', names: [word] };
  }

  return { kind: 'skip', next: index + 1 };
};

// An unresolved mode word may expand to `-c`, so the word after it may be the code. It may also be
// the file operand, so the first non-option word is a candidate while option scanning is active.
const unresolvedModeStep = (words: string[], index: number, names: string[]): UnresolvedStep => {
  const word = words[index] ?? '';
  const file = names.length === 0 && !isOptionWord(word) ? word : undefined;
  const operand = codeOperand(words, index + 1);

  if (operand.kind === 'unreadable') {
    return { kind: 'unreadable' };
  }

  return { kind: 'words', file, codes: operand.code === undefined ? [] : [operand.code] };
};

const stdinMayBeCode = (state: ModeState): boolean => state.stdin === 'stdinOrFile';

// `--` ends option scanning only while it is active. A candidate recorded before it stays a
// candidate and `--` is data for that candidate. Otherwise the next word is a file operand, and
// the words after it are positional arguments, never code.
const modeAtDoubleDash = (
  words: string[],
  index: number,
  codes: Codes,
  names: string[],
  state: ModeState,
): ShellMode => {
  const name = words[index + 1];

  if (names.length > 0) {
    const candidates = name === undefined ? names : [...names, name];
    const nextCodes = name === undefined ? codes : copyCodes(codes, [name]);

    return fileMode(candidates, nextCodes.values, namesMayBeCode(names) || stdinMayBeCode(state));
  }

  if (name === undefined) {
    return stdinMode(codes.values);
  }

  // Every vanishing word is dropped, so the first word that cannot vanish becomes the file
  // operand. Standard input is code only when no word remains.
  let end = index + 1;

  while (end < words.length && canExpandToNoWord(words[end] ?? '')) {
    end += 1;
  }

  const candidates = words.slice(index + 1, Math.min(end + 1, words.length));

  return fileMode(candidates, codes.values, end >= words.length || stdinMayBeCode(state));
};

// A file candidate from an ambiguous word still runs when a later word decides the mode, so keep it
// in a file result next to that mode's code.
const candidatesWithMode = (names: string[], mode: ShellMode, state: ModeState): ShellMode => {
  if (names.length === 0) {
    return mode;
  }

  if (mode.kind === 'inline') {
    return fileMode(names, mode.codes, stdinMayBeCode(state));
  }

  if (mode.kind === 'stdin') {
    return fileMode(names, mode.codes, true);
  }

  return mode;
};

// The words a brace mode option leaves for the shell after its first alternative. A first
// alternative with `c` makes the rest the code. A first alternative that starts with an expansion
// may become either code or an option, so the rest are both code and file candidates. A plain
// option makes them file operands; a value-taking option consumes its value first.
const braceFollowWords = (
  flattened: FlattenedAlternatives,
): { codes: string[]; names: string[] } => {
  const [first = '', ...rest] = flattened.words;

  if (flattened.truncated) {
    return { codes: rest, names: rest };
  }

  const firstOption = classifyShellOption(first);

  if (firstOption.kind === 'unreadable') {
    return { codes: rest, names: rest };
  }

  if (firstOption.kind === 'inlineCode') {
    return { codes: rest, names: [] };
  }

  if (!isOptionWord(first)) {
    return startsWithExpansion(first) ? { codes: rest, names: rest } : { codes: [], names: [] };
  }

  if (!takesShellOptionValue(first)) {
    return { codes: [], names: rest };
  }

  return { codes: [], names: rest.slice(1) };
};

// A mode option may also be a brace expansion that yields several words. Record its file
// candidate and every word that may follow it.
const unresolvedOptionStep = (
  words: string[],
  index: number,
  codes: Codes,
  names: string[],
): UnresolvedOptionResult => {
  const word = words[index] ?? '';
  const step = unresolvedModeStep(words, index, names);

  if (step.kind === 'unreadable') {
    return { kind: 'unreadable' };
  }

  if (step.file !== undefined) {
    names.push(step.file);
  }

  if (braceAlternatives(word) !== undefined) {
    const follow = braceFollowWords(flattenedAlternatives(word));

    addCodes(codes, follow.codes);
    names.push(...follow.names);
  }

  addCodes(codes, step.codes);

  return { kind: 'ok' };
};

const fileOperandMode = (names: string[], codes: Codes, state: ModeState): ShellMode =>
  fileMode(names, codes.values, namesMayBeCode(names) || stdinMayBeCode(state));

// A brace word read as a file operand names its first flattened alternative too. A word with a
// prefix or suffix keeps its raw form, because its words carry that text.
const addFirstAlternativeCandidate = (names: string[], word: string): void => {
  const flattened = flattenedAlternatives(word);
  const first = flattened.words[0] ?? '';
  const spansWholeWord = word.startsWith('{') && matchingBrace(word, 0) === word.length - 1;

  if (flattened.truncated || !spansWholeWord || first === word) {
    return;
  }

  names.push(first);
};

// An unresolved mode word either names a file operand itself or keeps the scan going as a
// possible option.
const unresolvedMode = (
  words: string[],
  index: number,
  codes: Codes,
  names: string[],
  state: ModeState,
): ShellMode | undefined => {
  const word = words[index] ?? '';

  if (!isModeOptionWord(word)) {
    if (state.stdin === 'on') {
      return candidatesWithMode(names, stdinMode(codes.values), state);
    }

    names.push(word);
    addFirstAlternativeCandidate(names, word);

    return fileOperandMode(names, codes, state);
  }

  if (unresolvedOptionStep(words, index, codes, names).kind === 'unreadable') {
    return { kind: 'unreadable' };
  }

  return undefined;
};

export const shellMode = (words: string[]): ShellMode => {
  const codes = emptyCodes();
  const names: string[] = [];
  const state: ModeState = { stdin: 'absent' };

  for (let index = 0; index < words.length; index += 1) {
    const word = words[index] ?? '';

    if (word === '--' || word === '-') {
      if (state.stdin === 'on') {
        return candidatesWithMode(names, stdinMode(codes.values), state);
      }

      return modeAtDoubleDash(words, index, codes, names, state);
    }

    // An option word is classified even when it holds an expansion, so an unreadable option word
    // never reaches the unresolved branch. That branch sees only non-option words.
    if (isUnresolvedWord(word) && !isOptionWord(word)) {
      const mode = unresolvedMode(words, index, codes, names, state);

      if (mode !== undefined) {
        return mode;
      }

      continue;
    }

    const step = resolvedModeStep(words, index, codes, state);

    if (step.kind === 'skip') {
      index = step.next - 1;

      continue;
    }

    // A later literal word is a second candidate while the first word could be an option, and then
    // the scan ends because the words after it are positional.
    if (step.kind === 'file') {
      names.push(...step.names);

      return fileOperandMode(names, codes, state);
    }

    return candidatesWithMode(names, step.mode, state);
  }

  if (names.length > 0) {
    return fileOperandMode(names, codes, state);
  }

  return stdinMode(codes.values);
};
