import { expect, it } from 'vitest';

import { sameDescription } from './descriptionMatch.js';

it.each<{
  name: string;
  saved: string;
  body: string | undefined;
  expected: boolean;
}>([
  {
    name: 'matches a star list marker against a dash marker',
    saved: '* one',
    body: '- one',
    expected: true,
  },
  {
    name: 'matches an indented star marker against an indented dash marker',
    saved: '  * two',
    body: '  - two',
    expected: true,
  },
  {
    name: 'does not treat a dash inside text as a list marker',
    saved: 'keep * dash',
    body: 'keep - dash',
    expected: false,
  },
  {
    name: 'does not match a changed marker inside a backtick fence',
    saved: '```\n* one\n```',
    body: '```\n- one\n```',
    expected: false,
  },
  {
    name: 'does not match a changed marker inside a tilde fence',
    saved: '~~~\n* one\n~~~',
    body: '~~~\n- one\n~~~',
    expected: false,
  },
  {
    name: 'matches markers outside a fence when the fenced text is equal',
    saved: '* one\n```\n* code\n```',
    body: '- one\n```\n* code\n```',
    expected: true,
  },
  {
    name: 'does not close a four-backtick fence with a three-backtick line',
    saved: '````\n```\n* a\n````',
    body: '````\n```\n- a\n````',
    expected: false,
  },
  {
    name: 'does not match a changed marker inside an indented code block',
    saved: 'Steps:\n\n    * code',
    body: 'Steps:\n\n    - code',
    expected: false,
  },
  {
    name: 'does not match a changed marker inside an indented code block in a list item',
    saved: '- item\n\n       * code',
    body: '- item\n\n       - code',
    expected: false,
  },
  {
    name: 'matches markers outside an indented code block whose text is equal',
    saved: '* one\n\n      * code',
    body: '- one\n\n      * code',
    expected: true,
  },
  {
    name: 'does not match when only one side has a code block',
    saved: '- * *\n\n    code',
    body: '* * *\n\n    code',
    expected: false,
  },
  {
    name: 'does not match a code block whose language changed',
    saved:
      '- * *\n  paragraph\n    ```js\n    text\n    ```\n\n# Separator\n\n* * *\n  paragraph\n    ```ts\n    text\n    ```',
    body: '* * *\n  paragraph\n    ```js\n    text\n    ```\n\n# Separator\n\n- * *\n  paragraph\n    ```ts\n    text\n    ```',
    expected: false,
  },
  {
    name: 'matches identical text the parser cannot read',
    saved: '>'.repeat(20_000) + ' a',
    body: '>'.repeat(20_000) + ' a',
    expected: true,
  },
  {
    name: 'reports a change when the parser cannot read text that differs only by a list marker',
    saved: '>'.repeat(20_000) + ' a\n\n* b',
    body: '>'.repeat(20_000) + ' a\n\n- b',
    expected: false,
  },
  {
    name: 'reports a change for deeply nested text that differs',
    saved: '>'.repeat(20_000) + ' a',
    body: '>'.repeat(20_000) + ' b',
    expected: false,
  },
  {
    name: 'does not match a changed marker inside a fenced block in an HTML block',
    saved: '<pre>\n```\n* code\n```\n</pre>',
    body: '<pre>\n```\n- code\n```\n</pre>',
    expected: false,
  },
  {
    name: 'does not match a changed marker inside an HTML block',
    saved: '<pre>\n* one\n</pre>',
    body: '<pre>\n- one\n</pre>',
    expected: false,
  },
  {
    name: 'matches markers outside an HTML block whose text is equal',
    saved: '<div>\nx\n</div>\n\n* b',
    body: '<div>\nx\n</div>\n\n- b',
    expected: true,
  },
  {
    name: 'does not match a code block that moved to another section',
    saved:
      '- * *\n  paragraph\n    ```\n    * code\n    ```\n\n# Separator\n\n* * *\n  paragraph\n    ```\n    - code\n    ```',
    body: '* * *\n  paragraph\n    ```\n    - code\n    ```\n\n# Separator\n\n- * *\n  paragraph\n    ```\n    * code\n    ```',
    expected: false,
  },
  {
    name: 'does not match an HTML block against an indented code block with the same text',
    saved: '- * *\n\n    <pre>x</pre>',
    body: '* * *\n\n    <pre>x</pre>',
    expected: false,
  },
  {
    name: 'matches markers that split a list before a literal block',
    saved: '* a\n\n- b\n\n```\nx\n```',
    body: '- a\n\n- b\n\n```\nx\n```',
    expected: true,
  },
  {
    name: 'does not match a list item against the same text without a marker',
    saved: '* one',
    body: 'one',
    expected: false,
  },
  {
    name: 'does not match text split across lines against the same text on one line',
    saved: 'one\ntwo',
    body: 'onetwo',
    expected: false,
  },
  {
    name: 'closes a fence with a closing line that has trailing spaces',
    saved: '```\n* a\n```   \n* b',
    body: '```\n* a\n```   \n- b',
    expected: true,
  },
  {
    name: 'never matches a missing body',
    saved: '',
    body: undefined,
    expected: false,
  },
  {
    name: 'matches a saved description with a final newline against a body without one',
    saved: 'one\n',
    body: 'one',
    expected: true,
  },
  {
    name: 'matches a body whose final newline Linear does not store',
    saved: 'one',
    body: 'one\n',
    expected: true,
  },
  {
    name: 'matches a body that ends with more than one newline',
    saved: 'one',
    body: 'one\n\n',
    expected: true,
  },
  {
    name: 'matches a body that ends with a CRLF newline',
    saved: 'one',
    body: 'one\r\n',
    expected: true,
  },
  {
    name: 'matches a body whose lines end with CRLF',
    saved: 'one\ntwo',
    body: 'one\r\ntwo\r\n',
    expected: true,
  },
  {
    name: 'matches a body whose lines end with a lone CR',
    saved: 'one\ntwo',
    body: 'one\rtwo\r',
    expected: true,
  },
  {
    name: 'counts trailing spaces before the final newline as a change',
    saved: 'one',
    body: 'one  \n',
    expected: false,
  },
  {
    name: 'counts a changed line before the final newline as a change',
    saved: 'one',
    body: 'two\n',
    expected: false,
  },
])('$name', ({ saved, body, expected }) => {
  expect(sameDescription(saved, body)).toBe(expected);
});
