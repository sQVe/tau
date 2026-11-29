export type ShellRedirectionOperator =
  | '<'
  | '>'
  | '>>'
  | '>|'
  | '<>'
  | '>&'
  | '<&'
  | '&>'
  | '&>>'
  | '<<<';

export type ShellInputKind = 'file' | 'duplicate' | 'heredoc' | 'hereString';

export interface PendingRedirection {
  fileDescriptor: number | undefined;
  descriptor: string | undefined;
  operator: ShellRedirectionOperator;
}

export const fileDescriptorOf = (descriptor: string | undefined): number | undefined =>
  descriptor === undefined ? undefined : Number(descriptor);

// A digit word touching `<` or `>` is a file descriptor. Quoting makes it an ordinary word.
const isDigitWord = (word: string): boolean => /^\d+$/u.test(word);

export const isIoNumber = (
  word: string,
  wordQuoted: boolean,
  redirectionFollows: boolean,
): boolean => redirectionFollows && !wordQuoted && isDigitWord(word);

// `n>&m` copies descriptor m onto descriptor n, which can carry an input descriptor onward. The
// bare `>&word` form is output only.
export const inputKind = (
  operator: ShellRedirectionOperator,
  descriptor: string | undefined,
  target: string,
): ShellInputKind | undefined => {
  if (operator === '<' || operator === '<>') {
    return 'file';
  }

  if (operator === '<&') {
    return 'duplicate';
  }

  if (operator === '<<<') {
    return 'hereString';
  }

  if (operator === '>&' && descriptor !== undefined && isDigitWord(target)) {
    return 'duplicate';
  }

  return undefined;
};

const longestRedirection = '<<<';
const doubledRedirectionOperators = ['<>', '<&', '>>', '>&', '>|'] as const;

// Consume one redirection operator. A heredoc keeps its own redirection variant, so its operator
// stays out of `ShellRedirectionOperator`.
export const readRedirectionOperator = (
  source: string,
  position: number,
):
  | { kind: 'heredoc'; stripsTabs: boolean; end: number }
  | { kind: 'redirection'; operator: ShellRedirectionOperator; end: number } => {
  const rest = source.slice(position, position + longestRedirection.length);

  if (rest === longestRedirection) {
    return {
      kind: 'redirection',
      operator: longestRedirection,
      end: position + longestRedirection.length,
    };
  }

  if (rest.startsWith('<<')) {
    const stripsTabs = rest === '<<-';
    const end = position + (stripsTabs ? '<<-'.length : '<<'.length);

    return { kind: 'heredoc', stripsTabs, end };
  }

  const doubled = doubledRedirectionOperators.find((candidate) => rest.startsWith(candidate));
  const single = rest.startsWith('<') ? '<' : '>';
  const operator: ShellRedirectionOperator = doubled ?? single;

  return { kind: 'redirection', operator, end: position + operator.length };
};
