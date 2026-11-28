export interface HeredocOperator {
  stripsTabs: boolean;
  descriptor: string | undefined;
}

export interface HeredocDelimiter {
  delimiter: string;
  stripsTabs: boolean;
}

export const readHeredocBody = (
  source: string,
  position: number,
  { delimiter, stripsTabs }: HeredocDelimiter,
): { body: string; end: number } => {
  let body = '';
  let cursor = position;

  while (cursor < source.length) {
    const lineEnd = source.indexOf('\n', cursor);
    const end = lineEnd === -1 ? source.length : lineEnd;
    const line = source.slice(cursor, end);
    const comparedLine = stripsTabs ? line.replace(/^\t+/, '') : line;

    cursor = end + 1;

    if (comparedLine === delimiter) {
      break;
    }

    body += `${line}\n`;
  }

  return { body, end: cursor };
};
