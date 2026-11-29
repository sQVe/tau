// A shell reads its option letters from a `-` word, which turns them on, and a `+` word, which turns
// them off. The letters are the leading run of letters in the word; the rest is attached text, such
// as the code in `-c'git commit'`. Every letter is an option letter, including the letters after an
// `o` or `O` value letter. The shells disagree on where the value sits when a value letter has two
// or more letters after it, so the parser reports such a word as unreadable.

// Whether the shell reads its code from standard input. `-s` and `--stdin` turn it on. Bash and sh
// ignore the marker on `s`, so `+s` also turns it on, while zsh honours it and reads the first
// operand as a script file. `stdinOrFile` is that union: standard input may be code, and the first
// operand may also be a script file.
export type ShellStdinMode = 'on' | 'stdinOrFile' | 'absent';

// What one shell option word does. `inlineCode` means the word turns on `c`, so the shell reads its
// code from a word instead of a script file, and `attached` is the non-letter tail the word carries
// after its letters. `value` takes the next word as its value. `plain` is an option word that
// changes neither. `unreadable` means the shells disagree on where the value is, so no reading is
// safe. An `inlineCode` word may also turn on `s`, as `-sc` does, but both guards run the `c` word
// first, so the parser does not report that effect.
export type ShellOptionWord =
  | {
      readonly kind: 'inlineCode';
      readonly attached: string | undefined;
      readonly takesValue: boolean;
    }
  | { readonly kind: 'stdin'; readonly mode: ShellStdinMode; readonly takesValue: boolean }
  | { readonly kind: 'value' }
  | { readonly kind: 'plain' }
  | { readonly kind: 'unreadable' };

interface LetterCluster {
  readonly letters: string;
  readonly tail: string;
}

interface LetterOptions {
  readonly kind: 'options';
  readonly attached: string | undefined;
  readonly inline: boolean;
  readonly stdin: ShellStdinMode;
  readonly takesValue: boolean;
}

type LetterReading = LetterOptions | { readonly kind: 'unreadable' };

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

const firstValueIndex = (letters: string): number => {
  for (let index = 0; index < letters.length; index += 1) {
    if (valueLetter(letters[index])) {
      return index;
    }
  }

  return -1;
};

// A value letter with no letter after it agrees in every shell: the next word is the value. One
// non-value letter after it is still the bash reading, because zsh rejects every one-letter option
// name. Any other tail leaves the shells disagreeing on where the value is.
const valuePositionIsDoubtful = (letters: string): boolean => {
  const valueIndex = firstValueIndex(letters);

  if (valueIndex === -1) {
    return false;
  }

  const after = letters.slice(valueIndex + 1);

  if (after.length >= 2) {
    return true;
  }

  return after.length === 1 && valueLetter(after[0]);
};

// A word with a non-letter tail keeps the attached-code reading of `-c'cmd'`, so the letters after
// `c` join that tail. Without a tail, the letters after `c` are option letters and carry no code.
const stdinModeOf = (letters: string, marker: '-' | '+'): ShellStdinMode => {
  if (!letters.includes('s')) {
    return 'absent';
  }

  return marker === '-' ? 'on' : 'stdinOrFile';
};

const letterReading = (cluster: LetterCluster, marker: '-' | '+'): LetterReading => {
  if (valuePositionIsDoubtful(cluster.letters)) {
    return { kind: 'unreadable' };
  }

  const inlineIndex = cluster.letters.indexOf('c');
  const inline = inlineIndex !== -1;
  const stdin = stdinModeOf(cluster.letters, marker);
  const takesValue = firstValueIndex(cluster.letters) !== -1 && cluster.tail === '';

  const attached =
    inline && cluster.tail !== ''
      ? cluster.letters.slice(inlineIndex + 1) + cluster.tail
      : undefined;

  return { kind: 'options', attached, inline, stdin, takesValue };
};

export const classifyShellOption = (word: string): ShellOptionWord => {
  if (longValueOptions.has(word)) {
    return { kind: 'value' };
  }

  if (word === longStdinOption) {
    return { kind: 'stdin', mode: 'on', takesValue: false };
  }

  const marker = markerOf(word);

  if (marker === undefined) {
    return { kind: 'plain' };
  }

  const cluster = clusterOf(word);
  const reading = letterReading(cluster, marker);

  if (reading.kind === 'unreadable') {
    return { kind: 'unreadable' };
  }

  if (reading.inline) {
    return { kind: 'inlineCode', attached: reading.attached, takesValue: reading.takesValue };
  }

  if (reading.stdin === 'absent') {
    return reading.takesValue ? { kind: 'value' } : { kind: 'plain' };
  }

  return { kind: 'stdin', mode: reading.stdin, takesValue: reading.takesValue };
};

export const takesShellOptionValue = (word: string): boolean => {
  const option = classifyShellOption(word);

  if (option.kind === 'value') {
    return true;
  }

  return option.kind === 'plain' || option.kind === 'unreadable' ? false : option.takesValue;
};
