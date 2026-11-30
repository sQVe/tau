export const commaChain = (levels: number, first: string, second: string): string =>
  `${'{'.repeat(levels)}${first}${`,${second}}`.repeat(levels)}`;
