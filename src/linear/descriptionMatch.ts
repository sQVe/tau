import { Lexer } from 'marked';
import type { Token } from 'marked';

interface LiteralBlock {
  type: 'code' | 'html';
  text: string;
  line: number;
}

const newlineCount = (text: string) => text.split('\n').length - 1;

const collectLiteralBlocks = (tokens: readonly Token[], startLine: number): LiteralBlock[] => {
  const blocks: LiteralBlock[] = [];
  let line = startLine;

  for (const token of tokens) {
    if (token.type === 'code' || token.type === 'html') {
      if (typeof token.text === 'string') {
        blocks.push({ type: token.type, text: token.text, line });
      }
    } else if (token.type === 'list' && Array.isArray(token.items)) {
      blocks.push(...collectLiteralBlocks(token.items, line));
    } else if ('tokens' in token && Array.isArray(token.tokens)) {
      blocks.push(...collectLiteralBlocks(token.tokens, line));
    }

    line += newlineCount(token.raw);
  }

  return blocks;
};

const literalBlocks = (description: string): LiteralBlock[] =>
  collectLiteralBlocks(Lexer.lex(description), 1);

const withoutListMarkers = (description: string) =>
  description
    .split('\n')
    .map((line) => line.replace(/^(\s*)[*-] /u, '$1- '))
    .join('\n');

// Linear drops the newlines that end a description, so compare both sides as Linear stores them.
const withoutTrailingNewlines = (description: string) => {
  let end = description.length;

  while (description.charAt(end - 1) === '\n') {
    end -= 1;
  }

  return description.slice(0, end);
};

// Linear stores line feeds, so a body file saved with other line endings would differ on every line.
const toLineFeeds = (description: string) =>
  description.replaceAll('\r\n', '\n').replaceAll('\r', '\n');

const normalized = (description: string) => withoutTrailingNewlines(toLineFeeds(description));

const equalLiteralBlocks = (left: readonly LiteralBlock[], right: readonly LiteralBlock[]) => {
  if (left.length !== right.length) {
    return false;
  }

  return left.every((block, index) => {
    const other = right[index];

    if (other === undefined) {
      return false;
    }

    const sameLocation = block.type === other.type && block.line === other.line;

    return sameLocation && block.text === other.text;
  });
};

const sameLiteralBlocks = (saved: string, body: string): boolean => {
  try {
    return equalLiteralBlocks(literalBlocks(saved), literalBlocks(body));
  } catch {
    // marked can throw on deeply nested input, and the comparison fails toward reporting a write.
    return false;
  }
};

export const sameDescription = (saved: string, body: string | undefined): boolean => {
  if (body === undefined) {
    return false;
  }

  const savedNormalized = normalized(saved);
  const bodyNormalized = normalized(body);

  if (savedNormalized === bodyNormalized) {
    return true;
  }

  if (withoutListMarkers(savedNormalized) !== withoutListMarkers(bodyNormalized)) {
    return false;
  }

  return sameLiteralBlocks(savedNormalized, bodyNormalized);
};
