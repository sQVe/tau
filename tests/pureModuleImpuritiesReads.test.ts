import { expect, it } from 'vitest';

import { testRegistry, wrapperForms } from './pureModuleHarness.js';
import { impurities } from './pureModuleImpurities.js';

const effectReads: [string, string][] = [
  ['Date', 'now'],
  ['Math', 'random'],
  ['crypto', 'randomUUID'],
  ['performance', 'now'],
  ['process', 'env'],
];

const caughtReadSource = (name: string, member: string): string =>
  `export const read = () => {\n  try {\n    return 1;\n  } catch (${name}) {\n    return ${name}.${member};\n  }\n};\n`;

const namedFunctionReadSource = (name: string, member: string): string =>
  `export const read = function ${name}() {\n  return ${name}.${member};\n};\n`;

const namedClassReadSource = (name: string, member: string): string =>
  `export const read = class ${name} {\n  static read() {\n    return ${name}.${member};\n  }\n};\n`;

const hoistedShadowReadSource = (name: string, member: string): string =>
  `export const read = () => ${name}.${member};\nvar ${name} = { ${member}: 1 };\n`;

const shadowReadForms: [string, (name: string, member: string) => string][] = [
  ['a catch parameter', caughtReadSource],
  ['a function expression', namedFunctionReadSource],
  ['a class expression', namedClassReadSource],
  ['a var declared after the read', hoistedShadowReadSource],
];

const shadowReadCases = effectReads.flatMap(([name, member]) =>
  shadowReadForms.map(([form, source]): [string, string] => [
    `${name}.${member} on a name ${form} shadows`,
    source(name, member),
  ]),
);

it('reports a global effect member called through a global object', () => {
  const source =
    'export const go = () => {\n  globalThis.Date.now();\n  globalThis.crypto.randomUUID();\n  globalThis.process.env.HOME();\n};\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([
    'src/pure/decide.ts:2: Date.now',
    'src/pure/decide.ts:3: crypto.randomUUID',
    'src/pure/decide.ts:4: process.env',
  ]);
});

it('reports a global effect member read through a global object', () => {
  const source =
    'export const read = () => {\n  const now = globalThis.Date.now;\n  const env = globalThis.process.env;\n  const random = globalThis.Math.random;\n  const id = globalThis.crypto.randomUUID;\n  const clock = globalThis.performance.now;\n  return [now, env, random, id, clock];\n};\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([
    'src/pure/decide.ts:2: Date.now',
    'src/pure/decide.ts:3: process.env',
    'src/pure/decide.ts:4: Math.random',
    'src/pure/decide.ts:5: crypto.randomUUID',
    'src/pure/decide.ts:6: performance.now',
  ]);
});

it('does not report an effect member read on a local object', () => {
  const source =
    'const clock = { Date: { now: 1 }, process: { env: {} }, Math: { random: 1 }, crypto: { randomUUID: 1 }, performance: { now: 1 } };\nexport const read = () => {\n  const now = clock.Date.now;\n  const env = clock.process.env;\n  const random = clock.Math.random;\n  const id = clock.crypto.randomUUID;\n  const tick = clock.performance.now;\n  return [now, env, random, id, tick];\n};\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([]);
});

it('does not report an effect member read on a local that shadows a global object', () => {
  const source =
    'const globalThis = { Date: { now: 1 } };\nexport const read = () => globalThis.Date.now;\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([]);
});

it('reports an effect member read on the real global', () => {
  const source =
    'export const read = [Date.now, Math.random, crypto.randomUUID, performance.now, process.env];\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([
    'src/pure/decide.ts:1: Date.now',
    'src/pure/decide.ts:1: Math.random',
    'src/pure/decide.ts:1: crypto.randomUUID',
    'src/pure/decide.ts:1: performance.now',
    'src/pure/decide.ts:1: process.env',
  ]);
});

it('does not report an effect member read on a name a const in the module shadows', () => {
  const source =
    'const Date = { now: 1 };\nconst Math = { random: 1 };\nconst crypto = { randomUUID: 1 };\nconst performance = { now: 1 };\nconst process = { env: {} };\nexport const read = [Date.now, Math.random, crypto.randomUUID, performance.now, process.env];\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([]);
});

it('does not report an effect member read on a name a parameter shadows', () => {
  const source =
    'export const read = (Date, Math, crypto, performance, process) => [Date.now, Math.random, crypto.randomUUID, performance.now, process.env];\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([]);
});

it('does not report an effect member read on a name an import shadows', () => {
  const source =
    "import { Date, Math, crypto, performance, process } from './rules.js';\nexport const read = [Date.now, Math.random, crypto.randomUUID, performance.now, process.env];\n";

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([]);
});

it.each(shadowReadCases)('does not report %s', (_, source) => {
  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([]);
});

it('reports each effect member read on a name a multi-name var pattern shadows', () => {
  const source = 'export const read = [Date.now, Math.random];\nvar { Date, Math } = globalThis;\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([
    'src/pure/decide.ts:1: Date.now',
    'src/pure/decide.ts:1: Math.random',
  ]);
});

it('reports an effect member read through an alias of a global object', () => {
  const source = 'const process = globalThis.process;\nexport const read = process.env;\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([
    'src/pure/decide.ts:2: process.env',
  ]);
});

it('reports an effect member read through a destructured or chained global alias', () => {
  const destructured = 'const { Date } = globalThis;\nexport const read = Date.now;\n';

  const chained =
    'const globals = globalThis;\nconst Date = globals.Date;\nexport const read = Date.now;\n';

  expect(impurities('src/pure/decide.ts', destructured, testRegistry)).toEqual([
    'src/pure/decide.ts:2: Date.now',
  ]);

  expect(impurities('src/pure/decide.ts', chained, testRegistry)).toEqual([
    'src/pure/decide.ts:3: Date.now',
  ]);

  const stringKey = "const { 'Date': Date } = globalThis;\nexport const read = Date.now;\n";

  expect(impurities('src/pure/decide.ts', stringKey, testRegistry)).toEqual([
    'src/pure/decide.ts:2: Date.now',
  ]);
});

it('does not report an effect member read on a local that shadows an alias of a global', () => {
  const source =
    'const Date = globalThis.Date;\nexport const read = () => {\n  const Date = { now: 1 };\n  return Date.now;\n};\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([]);
});

it('reports an effect member read through a computed global alias', () => {
  const source = 'const process = globalThis[`process`];\nexport const read = process.env;\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([
    'src/pure/decide.ts:2: process.env',
  ]);
});

it('does not report an effect member read on a destructured property that is not the global', () => {
  const fromMember = 'const { process } = globalThis.config;\nexport const read = process.env;\n';

  const fromLoop =
    'export const read = () => {\n  for (const process of globalThis.processes) {\n    return process.env;\n  }\n};\n';

  expect(impurities('src/pure/decide.ts', fromMember, testRegistry)).toEqual([]);
  expect(impurities('src/pure/decide.ts', fromLoop, testRegistry)).toEqual([]);
});

it('reports an effect member read through a renamed binding', () => {
  const alias = 'const clock = globalThis.Date;\nexport const read = clock.now;\n';
  const renamed = 'const { process: proc } = globalThis;\nexport const read = proc.env;\n';

  expect(impurities('src/pure/decide.ts', alias, testRegistry)).toEqual([
    'src/pure/decide.ts:2: Date.now',
  ]);

  expect(impurities('src/pure/decide.ts', renamed, testRegistry)).toEqual([
    'src/pure/decide.ts:2: process.env',
  ]);
});

it('reports an effect member read through a computed destructuring key', () => {
  const source = "const { ['Date']: Date } = globalThis;\nexport const read = Date.now;\n";

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([
    'src/pure/decide.ts:2: Date.now',
  ]);
});

it('does not report an effect member read on a rest binding', () => {
  const source = 'const { ...rest } = globalThis;\nexport const read = rest.env;\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([]);
});

it('does not report an effect member read on a renamed or nested destructured binding', () => {
  const renamed = 'const { config: process } = globalThis;\nexport const read = process.env;\n';

  const nested = 'const { config: { process } } = globalThis;\nexport const read = process.env;\n';

  const element = 'const [process] = globalThis.list;\nexport const read = process.env;\n';

  expect(impurities('src/pure/decide.ts', renamed, testRegistry)).toEqual([]);
  expect(impurities('src/pure/decide.ts', nested, testRegistry)).toEqual([]);
  expect(impurities('src/pure/decide.ts', element, testRegistry)).toEqual([]);
});

it('reports an effect member read through an alias of a global name', () => {
  const source = 'const clock = Date;\nexport const read = clock.now;\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([
    'src/pure/decide.ts:2: Date.now',
  ]);
});

it('reports an effect member read on an alias reassigned to another global', () => {
  const source =
    'let clock = globalThis.Date;\nclock = globalThis.performance;\nexport const read = clock.now;\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([
    'src/pure/decide.ts:3: performance.now',
  ]);
});

it('reports an effect member read through an alias of a global value', () => {
  const source = 'const proc = process;\nexport const read = proc.env;\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([
    'src/pure/decide.ts:2: process.env',
  ]);
});

it('does not report an effect member read after a compound assignment', () => {
  const source =
    'let clock = { now: 1 };\nclock ||= globalThis.Date;\nexport const read = clock.now;\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([]);
});

it('does not report an effect member read on an alias that is reassigned', () => {
  const source =
    'let clock = globalThis.Date;\nclock = { now: 1 };\nexport const read = clock.now;\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([]);
});

const wrappedEffectFindings = [
  'src/pure/decide.ts:1: fetch()',
  'src/pure/decide.ts:2: Date.now',
  'src/pure/decide.ts:3: Math.random',
  'src/pure/decide.ts:4: crypto.randomUUID',
  'src/pure/decide.ts:5: performance.now',
  'src/pure/decide.ts:6: process.env',
];

const wrappedEffectSource = (wrap: (expression: string) => string): string =>
  [
    `export const load = () => ${wrap('globalThis')}.fetch('x');`,
    `export const now = () => ${wrap('Date')}.now();`,
    `export const random = () => ${wrap('Math')}.random();`,
    `export const id = () => ${wrap('crypto')}.randomUUID();`,
    `export const clock = () => ${wrap('performance')}.now();`,
    `export const env = ${wrap('process')}.env;`,
  ].join('\n');

it.each(wrapperForms)('reports a global effect read behind %s', (_, wrap) => {
  expect(impurities('src/pure/decide.ts', wrappedEffectSource(wrap), testRegistry)).toEqual(
    wrappedEffectFindings,
  );
});

it('does not report a global effect read behind a wrapper on a local object', () => {
  const source = [
    'const performance = { now: () => 1 };',
    "const crypto = { randomUUID: () => 'x' };",
    'const Date = { now: 1 };',
    'export const clock = () => (performance as unknown as Clock).now();',
    'export const id = () => (crypto as unknown as Crypto).randomUUID();',
    'export const tick = () => (Date as unknown as Clock).now;',
  ].join('\n');

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([]);
});
