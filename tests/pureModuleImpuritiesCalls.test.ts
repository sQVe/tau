import { expect, it } from 'vitest';

import { testRegistry, wrapperForms } from './pureModuleHarness.js';
import { impurities } from './pureModuleImpurities.js';

const effectCallNames = ['Date', 'fetch', 'require', 'setInterval', 'setTimeout'];

const parameterCallSource = (name: string): string =>
  `export const go = (${name}) => ${name}('x');\n`;

const importedCallSource = (name: string): string =>
  `import { ${name} } from './rules.js';\nexport const go = () => ${name}('x');\n`;

it('reports a global effect call and a crypto read', () => {
  const source =
    'export const go = () => {\n  fetch("x");\n  setTimeout(() => 1, 0);\n  setInterval(() => 1, 0);\n  return crypto.randomUUID() + crypto.getRandomValues(new Uint8Array(1));\n};\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([
    'src/pure/decide.ts:2: fetch()',
    'src/pure/decide.ts:3: setTimeout()',
    'src/pure/decide.ts:4: setInterval()',
    'src/pure/decide.ts:5: crypto.randomUUID',
    'src/pure/decide.ts:5: crypto.getRandomValues',
  ]);
});

it('reports a global effect call through a global object', () => {
  const source =
    'export const go = () => {\n  globalThis.fetch("x");\n  window.fetch("x");\n  global.fetch("x");\n  self.fetch("x");\n};\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([
    'src/pure/decide.ts:2: fetch()',
    'src/pure/decide.ts:3: fetch()',
    'src/pure/decide.ts:4: fetch()',
    'src/pure/decide.ts:5: fetch()',
  ]);
});

it('does not report a member call on a local object', () => {
  const objectSource = 'const handlers = { fetch: () => 1 };\nhandlers.fetch("x");\n';
  const parameterSource = 'export const go = (handlers) => handlers.fetch("x");\n';

  expect(impurities('src/pure/decide.ts', objectSource, testRegistry)).toEqual([]);
  expect(impurities('src/pure/decide.ts', parameterSource, testRegistry)).toEqual([]);
});

it('does not report a member call on an undeclared root that is not a global object', () => {
  const source = 'export const go = () => navigator.fetch("x");\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([]);
});

it('does not report a member call on a local that shadows a global object', () => {
  const source = 'const globalThis = { fetch: () => 1 };\nglobalThis.fetch("x");\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([]);
});

it('does not report a computed member call on a global object', () => {
  const source = 'export const go = (key) => globalThis[key]("x");\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([]);
});

it('does not report a dotted computed key on a global object', () => {
  const source = "export const go = () => globalThis['Date.now']();\n";

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([]);
});

it('does not report a local function that shadows a global effect call', () => {
  const source = 'const fetch = () => 1;\nfetch();\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([]);
});

it('reports a global effect name shadowed by a non-function local', () => {
  const globalAlias = 'const fetch = globalThis.fetch;\nfetch();\n';
  const windowAlias = 'const fetch = window.fetch;\nfetch();\n';

  expect(impurities('src/pure/decide.ts', globalAlias, testRegistry)).toEqual([
    'src/pure/decide.ts:2: fetch()',
  ]);

  expect(impurities('src/pure/decide.ts', windowAlias, testRegistry)).toEqual([
    'src/pure/decide.ts:2: fetch()',
  ]);
});

it('reports a global effect call through a renamed alias of a global object', () => {
  const source = 'const call = globalThis.fetch;\ncall("x");\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([
    'src/pure/decide.ts:2: fetch()',
  ]);
});

it('does not report a global effect call after the alias is reassigned to a local function', () => {
  const source = 'let call = globalThis.fetch;\ncall = () => 1;\ncall("x");\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([]);
});

it.each(effectCallNames)('does not report a call of a parameter named %s', (name) => {
  expect(impurities('src/pure/decide.ts', parameterCallSource(name), testRegistry)).toEqual([]);
});

it.each(effectCallNames)('does not report a call of an import named %s', (name) => {
  expect(impurities('src/pure/decide.ts', importedCallSource(name), testRegistry)).toEqual([]);
});

const wrappedCalleeSource = (wrap: (expression: string) => string): string =>
  [
    `export const load = () => ${wrap('fetch')}('x');`,
    `export const later = () => ${wrap('setTimeout')}(() => 1, 0);`,
    `export const repeat = () => ${wrap('setInterval')}(() => 1, 0);`,
    `export const legacy = () => ${wrap('require')}('./x');`,
    `export const clock = () => new ${wrap('Date')}();`,
  ].join('\n');

const wrappedCalleeFindings = [
  'src/pure/decide.ts:1: fetch()',
  'src/pure/decide.ts:2: setTimeout()',
  'src/pure/decide.ts:3: setInterval()',
  'src/pure/decide.ts:4: require()',
  'src/pure/decide.ts:5: new Date()',
];

it.each(wrapperForms)('reports a global effect call behind %s on the callee', (_, wrap) => {
  expect(impurities('src/pure/decide.ts', wrappedCalleeSource(wrap), testRegistry)).toEqual(
    wrappedCalleeFindings,
  );
});

it('does not report a wrapped call to a local function', () => {
  const source =
    'const load = () => 1;\nexport const go = () => (load as unknown as Fetcher)("x");\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([]);
});

it('does not report new Date on a local that shadows the global', () => {
  const source = 'const Date = class {};\nexport const read = () => new Date();\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([]);
});
