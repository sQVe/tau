interface Fence {
  character: string;
  length: number;
}

const openingFence = (line: string): Fence | undefined => {
  const marker = /^\s*(`{3,}|~{3,})/u.exec(line)?.[1];

  return marker === undefined ? undefined : { character: marker.charAt(0), length: marker.length };
};

const closesFence = (line: string, fence: Fence) => {
  const marker = /^\s*(`{3,}|~{3,})\s*$/u.exec(line)?.[1];

  return marker?.[0] === fence.character && marker.length >= fence.length;
};

const withoutListMarkers = (description: string) => {
  let fence: Fence | undefined;

  const lines = description.split('\n').map((line) => {
    if (fence !== undefined) {
      fence = closesFence(line, fence) ? undefined : fence;

      return line;
    }

    fence = openingFence(line);

    if (fence !== undefined) {
      return line;
    }

    return line.replace(/^(\s*)[*-] /u, '$1- ');
  });

  return lines.join('\n');
};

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

const comparable = (description: string) =>
  withoutListMarkers(withoutTrailingNewlines(toLineFeeds(description)));

export const sameDescription = (saved: string, body: string | undefined): boolean =>
  body !== undefined && comparable(saved) === comparable(body);
