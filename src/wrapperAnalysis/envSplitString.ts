// `env` splits the value of `-S`/`--split-string` with its own word rules, not the shell's: it
// honours single and double quotes and a fixed escape set. A `${VAR}` expansion depends on the
// environment, so the words cannot be known here and the caller must fail closed.
export type EnvSplitString =
  | { readonly kind: 'words'; readonly words: readonly string[] }
  | { readonly kind: 'unreadable' }
  | { readonly kind: 'ignored' };

type EnvEscape =
  | { readonly kind: 'character'; readonly value: string; readonly end: number }
  | { readonly kind: 'separator'; readonly end: number }
  | { readonly kind: 'stop' }
  | { readonly kind: 'invalid' };

interface EnvSplitState {
  readonly words: string[];
  word: string;
  started: boolean;
  index: number;
  quote: 'single' | 'double' | undefined;
}

const envWhitespace: ReadonlySet<string> = new Set([' ', '\t', '\n', '\r', '\v', '\f']);

const envEscapeCharacters: Readonly<Record<string, string>> = {
  '#': '#',
  $: '$',
  '"': '"',
  "'": "'",
  '\\': '\\',
  f: '\f',
  n: '\n',
  r: '\r',
  t: '\t',
  v: '\v',
};

const envEscape = (value: string, index: number, inDoubleQuotes: boolean): EnvEscape => {
  const next = value[index + 1];

  if (next === undefined) {
    return { kind: 'invalid' };
  }

  if (next === 'c') {
    return inDoubleQuotes ? { kind: 'invalid' } : { kind: 'stop' };
  }

  if (next === '_') {
    return inDoubleQuotes
      ? { kind: 'character', value: ' ', end: index + 2 }
      : { kind: 'separator', end: index + 2 };
  }

  const character = envEscapeCharacters[next];

  return character === undefined
    ? { kind: 'invalid' }
    : { kind: 'character', value: character, end: index + 2 };
};

const isSingleQuoteEscape = (character: string | undefined): boolean =>
  character === "'" || character === '\\';

const finishEnvWord = (state: EnvSplitState): void => {
  if (state.started) {
    state.words.push(state.word);
    state.word = '';
    state.started = false;
  }
};

const appendEnvText = (state: EnvSplitState, text: string): void => {
  state.word += text;
  state.started = true;
};

// Single quotes keep every character literal except \' and \\.
const readSingleQuotedCharacter = (
  value: string,
  state: EnvSplitState,
): EnvSplitString | undefined => {
  const character = value[state.index] ?? '';

  if (character === "'") {
    state.quote = undefined;
    state.index += 1;

    return undefined;
  }

  if (character === '\\' && isSingleQuoteEscape(value[state.index + 1])) {
    appendEnvText(state, value[state.index + 1] ?? '');
    state.index += 2;

    return undefined;
  }

  appendEnvText(state, character);
  state.index += 1;

  return undefined;
};

const readDoubleQuotedCharacter = (
  value: string,
  state: EnvSplitState,
): EnvSplitString | undefined => {
  const character = value[state.index] ?? '';

  if (character === '"') {
    state.quote = undefined;
    state.index += 1;

    return undefined;
  }

  if (character === '$') {
    return { kind: 'unreadable' };
  }

  if (character !== '\\') {
    appendEnvText(state, character);
    state.index += 1;

    return undefined;
  }

  const escaped = envEscape(value, state.index, true);

  if (escaped.kind !== 'character') {
    return { kind: 'ignored' };
  }

  appendEnvText(state, escaped.value);
  state.index = escaped.end;

  return undefined;
};

const readUnquotedEscape = (value: string, state: EnvSplitState): EnvSplitString | undefined => {
  const escaped = envEscape(value, state.index, false);

  if (escaped.kind === 'invalid') {
    return { kind: 'ignored' };
  }

  if (escaped.kind === 'stop') {
    finishEnvWord(state);

    return { kind: 'words', words: state.words };
  }

  if (escaped.kind === 'separator') {
    finishEnvWord(state);
    state.index = escaped.end;

    return undefined;
  }

  appendEnvText(state, escaped.value);
  state.index = escaped.end;

  return undefined;
};

const readUnquotedCharacter = (value: string, state: EnvSplitState): EnvSplitString | undefined => {
  const character = value[state.index] ?? '';

  if (envWhitespace.has(character)) {
    finishEnvWord(state);
    state.index += 1;

    return undefined;
  }

  if (character === '#' && !state.started) {
    return { kind: 'words', words: state.words };
  }

  if (character === "'" || character === '"') {
    state.quote = character === "'" ? 'single' : 'double';
    state.started = true;
    state.index += 1;

    return undefined;
  }

  if (character === '$') {
    return { kind: 'unreadable' };
  }

  if (character !== '\\') {
    appendEnvText(state, character);
    state.index += 1;

    return undefined;
  }

  return readUnquotedEscape(value, state);
};

// A `#` at the start of an argument comments out the rest, and `\c` ends the string.
export const splitEnvString = (value: string): EnvSplitString => {
  const state: EnvSplitState = {
    words: [],
    word: '',
    started: false,
    index: 0,
    quote: undefined,
  };

  while (state.index < value.length) {
    let result: EnvSplitString | undefined;

    if (state.quote === 'single') {
      result = readSingleQuotedCharacter(value, state);
    } else if (state.quote === 'double') {
      result = readDoubleQuotedCharacter(value, state);
    } else {
      result = readUnquotedCharacter(value, state);
    }

    if (result !== undefined) {
      return result;
    }
  }

  if (state.quote !== undefined) {
    return { kind: 'ignored' };
  }

  finishEnvWord(state);

  return { kind: 'words', words: state.words };
};

const splitStringPrefix = '--split-string=';
const splitStringOption = '--split-string';
const splitStringOptionLetter = 'S';

// `env` parses long options with getopt_long, which accepts any unambiguous abbreviation, so
// `--split` names the same option as `--split-string`.
const namesSplitStringOption = (word: string): boolean =>
  word.length > 2 && splitStringOption.startsWith(word);

// The long option takes its value after `=`, or as the next word.
const longSplitStringAt = (
  words: readonly string[],
  index: number,
): { value: string; end: number } | undefined => {
  const word = words[index] ?? '';

  if (namesSplitStringOption(word)) {
    return { value: words[index + 1] ?? '', end: index + 2 };
  }

  const equals = word.indexOf('=');
  const option = equals === -1 ? word : word.slice(0, equals);

  if (equals !== -1 && namesSplitStringOption(option)) {
    return { value: word.slice(equals + 1), end: index + 1 };
  }

  return word.startsWith(splitStringPrefix)
    ? { value: word.slice(splitStringPrefix.length), end: index + 1 }
    : undefined;
};

// A short option carries its value attached or as the next word, unless an earlier letter in the
// cluster takes the rest as its own value.
const shortSplitStringAt = (
  words: readonly string[],
  index: number,
  valueOptions: ReadonlySet<string>,
): { value: string; end: number } | undefined => {
  const word = words[index] ?? '';

  if (!word.startsWith('-') || word.startsWith('--')) {
    return undefined;
  }

  const letters = word.slice(1);

  for (let position = 0; position < letters.length; position += 1) {
    const letter = letters[position] ?? '';

    if (letter === splitStringOptionLetter) {
      const attached = letters.slice(position + 1);

      return attached === ''
        ? { value: words[index + 1] ?? '', end: index + 2 }
        : { value: attached, end: index + 1 };
    }

    if (valueOptions.has(`-${letter}`)) {
      return undefined;
    }
  }

  return undefined;
};

export const splitStringAt = (
  words: readonly string[],
  index: number,
  valueOptions: ReadonlySet<string>,
): { value: string; end: number } | undefined =>
  longSplitStringAt(words, index) ?? shortSplitStringAt(words, index, valueOptions);
