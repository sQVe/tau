import { expandsAnywhere } from './shellExpansion.js';

export type ShellStdinMode = 'on' | 'stdinOrFile' | 'absent';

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

const valueLetter = (letter: string | undefined): boolean => letter === 'o';

// bash takes the next word as the value of a capital `-O` and then runs the word after it, while zsh
// gives `-O` no value and runs the next word. The shells run different scripts and both run code, so
// a word with a capital `O` in its letters is unreadable.
const disputedValueLetter = 'O';

const namesDisputedValue = (letters: string): boolean => letters.includes(disputedValueLetter);

const firstValueIndex = (letters: string): number => {
  for (let index = 0; index < letters.length; index += 1) {
    if (valueLetter(letters[index])) {
      return index;
    }
  }

  return -1;
};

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

const stdinModeOf = (letters: string, marker: '-' | '+'): ShellStdinMode => {
  if (!letters.includes('s')) {
    return 'absent';
  }

  return marker === '-' ? 'on' : 'stdinOrFile';
};

const letterReading = (cluster: LetterCluster, marker: '-' | '+'): LetterReading => {
  if (namesDisputedValue(cluster.letters)) {
    return { kind: 'unreadable' };
  }

  if (valuePositionIsDoubtful(cluster.letters)) {
    return { kind: 'unreadable' };
  }

  const inlineIndex = cluster.letters.indexOf('c');
  const inline = inlineIndex !== -1;
  const stdin = stdinModeOf(cluster.letters, marker);
  const takesValue = firstValueIndex(cluster.letters) !== -1 && cluster.tail === '';

  // A word with a non-letter tail keeps the attached-code reading of `-c'cmd'`, so the letters after
  // `c` join that tail. Without a tail, the letters after `c` are option letters and carry no code.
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

  // The expansion may yield `-O`, `-o`, or a cluster that holds them, and the shells disagree on
  // those letters.
  if (expandsAnywhere(word)) {
    return { kind: 'unreadable' };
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
