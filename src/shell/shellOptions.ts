// A shell reads its option letters from a `-` word, which turns them on, and a `+` word, which turns
// them off. The letters are the leading run of letters in the word; the rest is attached text, such
// as the code in `-c'git commit'`. An `o` or `O` letter takes the rest of its word, or the next
// word, as its value, so the letters after it are not option letters.

// Whether the shell reads its code from standard input. `-s` and `--stdin` turn it on, and `+s`
// turns it off again.
export type ShellStdinMode = 'on' | 'off' | 'absent';

// What one shell option word does. `inlineCode` means the word turns on `c`, so the shell reads its
// code from a word instead of a script file, and `attached` is the code the word carries after that
// `c`. `value` takes the next word as its value. `plain` is an option word that changes neither.
// An `inlineCode` word may also turn on `s`, as `-sc` does, but both guards run the `c` word first,
// so the parser does not report that effect.
export type ShellOptionWord =
  | {
      readonly kind: 'inlineCode';
      readonly attached: string | undefined;
      readonly takesValue: boolean;
    }
  | { readonly kind: 'stdin'; readonly enabled: boolean; readonly takesValue: boolean }
  | { readonly kind: 'value' }
  | { readonly kind: 'plain' };

interface LetterCluster {
  readonly letters: string;
  readonly tail: string;
}

interface LetterEffects {
  readonly attached: string | undefined;
  readonly inline: boolean;
  readonly stdin: ShellStdinMode;
}

const longValueOptions: ReadonlySet<string> = new Set(['--init-file', '--rcfile']);

const longStdinOption = '--stdin';

const letterRun = /^[A-Za-z]*/u;

const clusterOf = (word: string): LetterCluster => {
  const letters = letterRun.exec(word.slice(1))?.[0] ?? '';

  return { letters, tail: word.slice(letters.length + 1) };
};

const markerOf = (word: string): '-' | '+' | undefined => {
  if (word.startsWith('-')) {
    return '-';
  }

  return word.startsWith('+') ? '+' : undefined;
};

const valueLetter = (letter: string | undefined): boolean => letter === 'o' || letter === 'O';

// A word that ends with `o` or `O` takes the next word as that option's value, as `-o pipefail`
// does.
const endsWithValueLetter = (cluster: LetterCluster): boolean =>
  cluster.tail === '' && valueLetter(cluster.letters.at(-1));

const letterEffects = (cluster: LetterCluster, marker: '-' | '+'): LetterEffects => {
  let inlineIndex = -1;
  let stdin: ShellStdinMode = 'absent';

  for (let index = 0; index < cluster.letters.length; index += 1) {
    const letter = cluster.letters[index];

    if (valueLetter(letter)) {
      break;
    }

    if (letter === 'c' && marker === '-' && inlineIndex === -1) {
      inlineIndex = index;
    }

    if (letter === 's') {
      stdin = marker === '-' ? 'on' : 'off';
    }
  }

  if (inlineIndex === -1) {
    return { attached: undefined, inline: false, stdin };
  }

  const code = cluster.letters.slice(inlineIndex + 1) + cluster.tail;
  const attached = code === '' ? undefined : code;

  return { attached, inline: true, stdin };
};

export const classifyShellOption = (word: string): ShellOptionWord => {
  if (longValueOptions.has(word)) {
    return { kind: 'value' };
  }

  if (word === longStdinOption) {
    return { kind: 'stdin', enabled: true, takesValue: false };
  }

  const marker = markerOf(word);

  if (marker === undefined) {
    return { kind: 'plain' };
  }

  const cluster = clusterOf(word);
  const takesValue = endsWithValueLetter(cluster);
  const effects = letterEffects(cluster, marker);

  if (effects.inline) {
    return { kind: 'inlineCode', attached: effects.attached, takesValue };
  }

  if (effects.stdin === 'absent') {
    return takesValue ? { kind: 'value' } : { kind: 'plain' };
  }

  return { kind: 'stdin', enabled: effects.stdin === 'on', takesValue };
};

export const takesShellOptionValue = (word: string): boolean => {
  const option = classifyShellOption(word);

  if (option.kind === 'value') {
    return true;
  }

  return option.kind === 'plain' ? false : option.takesValue;
};
