const nameCharacters = /[A-Za-z_0-9]/u;

const expansionPunctuation = new Set(['{', '(', '$']);

const specialParameters = new Set(['@', '*', '!', '-', '?', '#']);

const startsExpansion = (text: string, index: number): boolean => {
  const next = text[index + 1] ?? '';

  return expansionPunctuation.has(next) || nameCharacters.test(next) || specialParameters.has(next);
};

// The index of the `}` that matches the `{` at `openIndex`, counting nested braces.
export const matchingBrace = (word: string, openIndex: number): number | undefined => {
  if (word[openIndex] !== '{') {
    return undefined;
  }

  let depth = 0;

  for (let index = openIndex; index < word.length; index += 1) {
    const character = word[index];

    if (character === '{') {
      depth += 1;

      continue;
    }

    if (character === '}') {
      depth -= 1;

      if (depth === 0) {
        return index;
      }
    }
  }

  return undefined;
};

// A brace expansion starts with a `{` that is not part of a parameter expansion, which begins with
// `${`. A lone brace is a structural token, not a value.
export const isBraceExpansion = (word: string): boolean =>
  /(?<!\$)\{/u.test(word) && word.includes('}');

export const isStructuralBrace = (word: string): boolean => word === '}' || word === '{';

// A word that starts with a real expansion. A lone `$` and an unclosed backtick are literal.
export const startsWithExpansion = (text: string): boolean => {
  if (text.startsWith('`')) {
    return text.includes('`', 1);
  }

  return text.startsWith('$') && startsExpansion(text, 0);
};

// A `$` that starts an expansion, or a closed backtick, anywhere in the text. A lone `$` and an
// unclosed backtick are literal.
export const hasExpansionStart = (text: string): boolean => {
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === '$' && startsExpansion(text, index)) {
      return true;
    }

    if (text[index] === '`' && text.includes('`', index + 1)) {
      return true;
    }
  }

  return false;
};

// An unquoted expansion anywhere in a word can split into more words. A variable in a directory
// segment of a command word cannot, because the shell resolves it as a path.
export const expandsAnywhere = (word: string): boolean =>
  hasExpansionStart(word) || isBraceExpansion(word);
