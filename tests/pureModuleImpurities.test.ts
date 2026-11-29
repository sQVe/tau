import { expect, it } from 'vitest';

import { impurities } from './pureModuleImpurities.js';

const testRegistry = ['src/pure/decide.ts', 'src/pure/rules.ts'];

const functionPropertySource = (): string =>
  'const install = (api) => {\n  api.run = () => 1;\n};\n';

const aliasedFunctionPropertySource = (): string =>
  'const wrapper = () => 1;\nconst install = (api) => {\n  api.run = wrapper;\n};\n';

const parameterFunctionSource = (): string =>
  'const install = (api, callback) => {\n  api.run = callback;\n};\n';

const classPropertySource = (): string => 'const install = (api) => {\n  api.run = class {};\n};\n';

const aliasedClassPropertySource = (): string =>
  'const handler = class {};\nconst install = (api) => {\n  api.run = handler;\n};\n';

const classDeclarationPropertySource = (): string =>
  'class Handler {}\nconst install = (api) => {\n  api.run = Handler;\n};\n';

const endedBlockClassSource = (): string =>
  'const install = (api) => {\n  {\n    class Handler {}\n    Handler;\n  }\n  api.run = Handler;\n};\n';

const lateClassSource = (): string =>
  'const install = (api) => {\n  api.run = Handler;\n};\nclass Handler {}\n';

const importedFunctionPropertySource = (): string =>
  "import { api } from './rules.js';\napi.run = () => 1;\n";

const importedAliasPropertySource = (): string =>
  "import { api } from './rules.js';\nconst target = api;\ntarget.run = () => 1;\n";

const memberAliasPropertySource = (): string =>
  'export const install = (request) => {\n  const api = request.api;\n  api.run = () => 1;\n};\n';

const localMemberAliasSource = (): string =>
  'const handlers = { api: {} };\nexport const install = () => {\n  const api = handlers.api;\n  api.run = () => 1;\n};\n';

const endedSwitchClassSource = (): string =>
  'export const install = (api, value) => {\n  switch (value) {\n    case 1:\n      class Handler {}\n      Handler;\n  }\n  api.run = Handler;\n};\n';

const switchCaseClassSource = (): string =>
  'const install = (api) => {\n  switch (api) {\n    case 1:\n      class Handler {}\n      api.run = Handler;\n  }\n};\n';

const importedNestedFunctionPropertySource = (): string =>
  "import { api } from './rules.js';\napi.config.run = () => 1;\n";

const globalFunctionPropertySource = (): string =>
  'globalThis.install = () => 1;\nwindow.handler = () => 1;\nglobal.install = () => 1;\nprocess.handler = () => 1;\nself.install = () => 1;\n';

const localFunctionPropertySource = (): string =>
  'const handlers = {};\nhandlers.run = () => "";\n';

const shadowingImportSource = (): string =>
  "import { api } from './rules.js';\nexport const make = () => {\n  const api = {};\n  api.run = () => 1;\n  return api;\n};\n";

const shadowingParameterSource = (): string =>
  'export const install = (api) => {\n  {\n    const api = {};\n    api.run = () => 1;\n  }\n};\n';

const wrappedFunctionPropertySource = (): string =>
  'const install = (api) => {\n  api.run = (() => 1) as Handler;\n  api.next = (() => 1) satisfies Handler;\n  api.stop = <Handler>(() => 1);\n  api.again = (() => 1)!;\n};\n';

const destructuredEscapingSource = (): string =>
  'export const install = (request) => {\n  const { api } = request;\n  api.run = () => 1;\n};\n';

const importedFunctionValueSource = (): string =>
  "import { api, handler } from './rules.js';\napi.run = handler;\n";

const lateFunctionVariableSource = (): string =>
  'export const install = (api) => {\n  api.run = helper;\n};\nconst helper = () => 1;\n';

const destructuredFunctionSource = (): string =>
  'const helper = () => 1;\nexport const read = (api) => {\n  const { length } = helper;\n  api.run = length;\n};\n';

const hoistedVarFunctionSource = (): string =>
  'export const install = (api) => {\n  if (api) {\n    var later = () => 1;\n  }\n  api.run = later;\n};\n';

const hoistedFunctionPropertySource = (): string =>
  'export const install = (api) => {\n  api.run = later;\n};\nfunction later() {}\n';

const endedBlockFunctionSource = (): string =>
  'export const install = (api) => {\n  if (api) {\n    function later() {}\n    later();\n  }\n  api.run = later;\n};\n';

const siblingFunctionSource = (): string =>
  'const first = (api) => api;\nconst second = () => {\n  const api = {};\n  api.run = () => 1;\n  return api;\n};\n';

const siblingBindingSource = (): string =>
  'const first = () => {\n  const later = () => 1;\n  return later;\n};\nconst second = (api) => {\n  api.run = later;\n};\n';

const effectReads: [string, string][] = [
  ['Date', 'now'],
  ['Math', 'random'],
  ['crypto', 'randomUUID'],
  ['performance', 'now'],
  ['process', 'env'],
];

const effectCallNames = ['Date', 'fetch', 'require', 'setInterval', 'setTimeout'];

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

const parameterCallSource = (name: string): string =>
  `export const go = (${name}) => ${name}('x');\n`;

const importedCallSource = (name: string): string =>
  `import { ${name} } from './rules.js';\nexport const go = () => ${name}('x');\n`;

// Every parameter is a plain escaping value, so the analyser cannot tell a function parameter from
// an object one. This pins that limit until it reads parameter types.
it('does not report a function passed as a parameter when it escapes', () => {
  expect(impurities('src/pure/decide.ts', parameterFunctionSource(), testRegistry)).toEqual([]);
});

it('reports a function assigned to a property of a parameter', () => {
  expect(impurities('src/pure/decide.ts', functionPropertySource(), testRegistry)).toEqual([
    'src/pure/decide.ts:2: assigns a function or class to a property',
  ]);
});

it('reports a function assigned to a property through an alias', () => {
  expect(impurities('src/pure/decide.ts', aliasedFunctionPropertySource(), testRegistry)).toEqual([
    'src/pure/decide.ts:3: assigns a function or class to a property',
  ]);
});

it('reports a function assigned to a property of an imported binding', () => {
  expect(impurities('src/pure/decide.ts', importedFunctionPropertySource(), testRegistry)).toEqual([
    'src/pure/decide.ts:2: assigns a function or class to a property',
  ]);
});

it('reports a function assigned to a property through an imported alias', () => {
  expect(impurities('src/pure/decide.ts', importedAliasPropertySource(), testRegistry)).toEqual([
    'src/pure/decide.ts:3: assigns a function or class to a property',
  ]);
});

it('reports an escape through an alias of a parameter member', () => {
  expect(impurities('src/pure/decide.ts', memberAliasPropertySource(), testRegistry)).toEqual([
    'src/pure/decide.ts:3: assigns a function or class to a property',
  ]);
});

it('does not report an alias of a member of a local object', () => {
  expect(impurities('src/pure/decide.ts', localMemberAliasSource(), testRegistry)).toEqual([]);
});

it('keeps a class declared in a switch case inside the switch', () => {
  expect(impurities('src/pure/decide.ts', endedSwitchClassSource(), testRegistry)).toEqual([]);
});

it('reports a class assigned to a property of a parameter', () => {
  expect(impurities('src/pure/decide.ts', classPropertySource(), testRegistry)).toEqual([
    'src/pure/decide.ts:2: assigns a function or class to a property',
  ]);

  expect(impurities('src/pure/decide.ts', aliasedClassPropertySource(), testRegistry)).toEqual([
    'src/pure/decide.ts:3: assigns a function or class to a property',
  ]);
});

const wrappedAliasSource = (): string =>
  'export const install = (api) => {\n  const target = api as Api;\n  target.run = () => 1;\n};\n';

const wrappedDestructuredSource = (): string =>
  'export const install = (request) => {\n  const { api } = request as Request;\n  api.run = () => 1;\n};\n';

const wrappedMemberSource = (): string =>
  'export const install = (api) => {\n  (api as Api).run = () => 1;\n};\n';

const staticBlockClassSource = (): string =>
  'class Holder {\n  static {\n    class Handler {}\n    const install = (api) => {\n      api.run = Handler;\n    };\n    install;\n  }\n}\n';

const staticBlockVarSource = (): string =>
  'export const install = (api) => {\n  class Holder {\n    static {\n      var handler = () => 1;\n    }\n  }\n  api.run = handler;\n};\n';

const forOfMemberSource = (): string =>
  'export const install = (request) => {\n  for (const item of request.items) {\n    item.handler = () => 1;\n  }\n};\n';

const leakedForOfBindingSource = (): string =>
  "import { api } from './rules.js';\nfor (const api of items) {\n}\napi.run = () => 1;\n";

const forInKeySource = (): string =>
  'export const install = (request) => {\n  for (const key in request.headers) {\n    const name = key;\n    name.x = () => 1;\n  }\n};\n';

const leakedForInBindingSource = (): string =>
  "import { key } from './rules.js';\nexport const install = (request) => {\n  for (const key in request.headers) {\n  }\n  key.run = () => 1;\n};\n";

it('reports a class declaration assigned to a property of a parameter', () => {
  expect(impurities('src/pure/decide.ts', classDeclarationPropertySource(), testRegistry)).toEqual([
    'src/pure/decide.ts:3: assigns a function or class to a property',
  ]);
});

it('reports a class declaration assigned before its declaration', () => {
  expect(impurities('src/pure/decide.ts', lateClassSource(), testRegistry)).toEqual([
    'src/pure/decide.ts:2: assigns a function or class to a property',
  ]);
});

it('does not report a class declaration from an ended block', () => {
  expect(impurities('src/pure/decide.ts', endedBlockClassSource(), testRegistry)).toEqual([]);
});

it('reports a class declaration in a switch case', () => {
  expect(impurities('src/pure/decide.ts', switchCaseClassSource(), testRegistry)).toEqual([
    'src/pure/decide.ts:5: assigns a function or class to a property',
  ]);
});

it('reports a class declaration in a static block', () => {
  expect(impurities('src/pure/decide.ts', staticBlockClassSource(), testRegistry)).toEqual([
    'src/pure/decide.ts:5: assigns a function or class to a property',
  ]);
});

it('does not let a static block var escape into the enclosing function', () => {
  expect(impurities('src/pure/decide.ts', staticBlockVarSource(), testRegistry)).toEqual([]);
});

it('reports an escape through a for-of loop binding', () => {
  expect(impurities('src/pure/decide.ts', forOfMemberSource(), testRegistry)).toEqual([
    'src/pure/decide.ts:3: assigns a function or class to a property',
  ]);
});

it('keeps a for-of loop binding inside the loop', () => {
  expect(impurities('src/pure/decide.ts', leakedForOfBindingSource(), testRegistry)).toEqual([
    'src/pure/decide.ts:4: assigns a function or class to a property',
  ]);
});

it('does not pass the enumerated object kind to a for-in key', () => {
  expect(impurities('src/pure/decide.ts', forInKeySource(), testRegistry)).toEqual([]);
});

it('keeps a for-in loop binding inside the loop', () => {
  expect(impurities('src/pure/decide.ts', leakedForInBindingSource(), testRegistry)).toEqual([
    'src/pure/decide.ts:5: assigns a function or class to a property',
  ]);
});

it('reports a function assigned to a property of a global or of a nested member chain', () => {
  expect(impurities('src/pure/decide.ts', globalFunctionPropertySource(), testRegistry)).toEqual([
    'src/pure/decide.ts:1: assigns a function or class to a property',
    'src/pure/decide.ts:2: assigns a function or class to a property',
    'src/pure/decide.ts:3: assigns a function or class to a property',
    'src/pure/decide.ts:4: assigns a function or class to a property',
    'src/pure/decide.ts:5: assigns a function or class to a property',
  ]);

  expect(
    impurities('src/pure/decide.ts', importedNestedFunctionPropertySource(), testRegistry),
  ).toEqual(['src/pure/decide.ts:2: assigns a function or class to a property']);
});

it('does not report a function assigned to a property of a local object', () => {
  expect(impurities('src/pure/decide.ts', localFunctionPropertySource(), testRegistry)).toEqual([]);
});

it('does not report a local that shadows an import', () => {
  expect(impurities('src/pure/decide.ts', shadowingImportSource(), testRegistry)).toEqual([]);
});

it('does not report a local that shadows a parameter', () => {
  expect(impurities('src/pure/decide.ts', shadowingParameterSource(), testRegistry)).toEqual([]);
});

it('does not report a destructured binding as a function', () => {
  expect(impurities('src/pure/decide.ts', destructuredFunctionSource(), testRegistry)).toEqual([]);
});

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

it('does not apply a function assignment to a shadowed binding', () => {
  const localShadow =
    'let clock = { now: 1 };\nexport const read = () => {\n  clock = globalThis.Date;\n  {\n    const clock = { now: 2 };\n    return clock.now;\n  }\n};\n';

  const globalShadow =
    'let clock = globalThis.Date;\nexport const read = () => {\n  clock = { now: 1 };\n  {\n    const clock = globalThis.performance;\n    return clock.now;\n  }\n};\n';

  expect(impurities('src/pure/decide.ts', localShadow, testRegistry)).toEqual([]);

  expect(impurities('src/pure/decide.ts', globalShadow, testRegistry)).toEqual([
    'src/pure/decide.ts:6: performance.now',
  ]);
});

it('reports an effect member read after a function assigns an outer binding', () => {
  const source =
    'let clock = { now: 1 };\nexport const read = () => {\n  clock = globalThis.Date;\n  return clock.now;\n};\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([
    'src/pure/decide.ts:4: Date.now',
  ]);
});

it('does not report an effect member read after an assignment in the same function', () => {
  const source =
    'let clock = globalThis.Date;\nexport const read = () => {\n  clock = { now: 1 };\n  return clock.now;\n};\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([]);
});

it('does not report an effect member read after an uncalled assignment', () => {
  const source =
    'let clock = { now: 1 };\nconst install = () => {\n  clock = globalThis.performance;\n};\nexport const read = clock.now;\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([]);
});

it('does not report an effect member read after a static block clears the path', () => {
  const source =
    'let clock = globalThis.Date;\nclass Holder {\n  static {\n    clock = { now: 1 };\n  }\n}\nexport const read = clock.now;\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([]);
});

it('reports an effect member read after a static block assigns a global', () => {
  const source =
    'let clock = { now: 1 };\nclass Holder {\n  static {\n    clock = globalThis.performance;\n  }\n}\nexport const read = clock.now;\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([
    'src/pure/decide.ts:7: performance.now',
  ]);
});

it('reports an effect member read after an uncalled assignment that would clear the path', () => {
  const source =
    'let clock = globalThis.Date;\nconst reset = () => {\n  clock = 1;\n};\nexport const read = clock.now;\n';

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([
    'src/pure/decide.ts:5: Date.now',
  ]);
});

// A write that may not run can add a global value to an alias and can never clear one, so a read
// reports every global value that reaches it.
const aliasWriteCases: { expected: string[]; name: string; source: string }[] = [
  {
    expected: [],
    name: 'does not report an effect member read after a plain assignment clears the alias',
    source: 'let clock = globalThis.Date;\nclock = { now: 1 };\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:3: performance.now'],
    name: 'reports an effect member read after a plain assignment to another global',
    source:
      'let clock = globalThis.Date;\nclock = globalThis.performance;\nexport const read = clock.now;\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read after a destructuring assignment clears the alias',
    source: 'let clock = globalThis.Date;\n({ clock } = other);\nexport const read = clock.now;\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read on a loop head inside its own body',
    source:
      'let clock = globalThis.Date;\nlet read = 0;\nfor (clock of other) {\n  read = clock.now;\n}\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read on a for-in head inside its own body',
    source: 'let clock = globalThis.Date;\nfor (clock in other) {\n  clock.now;\n}\n',
  },
  {
    expected: ['src/pure/decide.ts:4: Date.now'],
    name: 'reports an effect member read after a loop head that may not run',
    source:
      'let clock = globalThis.Date;\nfor (clock of other) {\n}\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:4: Date.now'],
    name: 'reports an effect member read after a loop body assigns a global',
    source:
      'let clock = { now: 1 };\nfor (clock of other) {\n  clock = globalThis.Date;\n  clock.now;\n}\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read after a called function clears the alias',
    source:
      'let clock = globalThis.Date;\nconst reset = () => {\n  clock = { now: 1 };\n};\nreset();\nexport const read = clock.now;\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read after a called function destructures the alias',
    source:
      'let clock = globalThis.Date;\nconst reset = () => {\n  ({ clock } = other);\n};\nreset();\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:6: Date.now'],
    name: 'reports an effect member read after a called function assigns a global',
    source:
      'let clock = { now: 1 };\nconst set = () => {\n  clock = globalThis.Date;\n};\nset();\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:5: Date.now'],
    name: 'reports an effect member read after a function the module never calls clears the alias',
    source:
      'let clock = globalThis.Date;\nconst reset = () => {\n  clock = { now: 1 };\n};\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:5: Date.now'],
    name: 'reports an effect member read after a conditional assignment clears the alias',
    source:
      'let clock = globalThis.Date;\nif (maybe) {\n  clock = { now: 1 };\n}\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:5: Date.now'],
    name: 'reports an effect member read after a conditional destructuring assignment',
    source:
      'let clock = globalThis.Date;\nif (maybe) {\n  ({ clock } = other);\n}\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:5: Date.now'],
    name: 'reports an effect member read after a loop-body assignment clears the alias',
    source:
      'let clock = globalThis.Date;\nwhile (maybe) {\n  clock = { now: 1 };\n}\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:7: Date.now'],
    name: 'reports an effect member read after a try-block assignment clears the alias',
    source:
      'let clock = globalThis.Date;\ntry {\n  clock = { now: 1 };\n} catch {\n  clock = { now: 2 };\n}\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:3: Date.now'],
    name: 'reports an effect member read after a logical assignment clears the alias',
    source:
      'let clock = globalThis.Date;\nmaybe && (clock = { now: 1 });\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:8: Date.now'],
    name: 'reports an effect member read after a conditional call clears the alias',
    source:
      'let clock = globalThis.Date;\nconst reset = () => {\n  clock = { now: 1 };\n};\nif (maybe) {\n  reset();\n}\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:8: Date.now'],
    name: 'reports an effect member read after a call inside another function clears the alias',
    source:
      'let clock = globalThis.Date;\nconst reset = () => {\n  clock = { now: 1 };\n};\nconst run = () => {\n  reset();\n};\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:5: Date.now'],
    name: 'reports an effect member read after a conditional assignment adds a global',
    source:
      'let clock = { now: 1 };\nif (maybe) {\n  clock = globalThis.Date;\n}\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:7: Date.now'],
    name: 'reports an effect member read after a conditional assignment makes the value global',
    source:
      'let source = { now: 1 };\nif (maybe) {\n  source = globalThis.Date;\n}\nlet clock = { now: 1 };\nclock = source;\nexport const read = clock.now;\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read after a call before a hoisted declaration',
    source:
      'let clock = globalThis.Date;\nreset();\nfunction reset() {\n  clock = { now: 1 };\n}\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:3: Date.now'],
    name: 'reports an effect member read after a conditional expression clears the alias',
    source:
      'let clock = globalThis.Date;\nmaybe ? (clock = { now: 1 }) : 0;\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:5: Date.now'],
    name: 'reports an effect member read after a for-loop body clears the alias',
    source:
      'let clock = globalThis.Date;\nfor (; maybe; ) {\n  clock = { now: 1 };\n}\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:5: Date.now'],
    name: 'reports an effect member read after a do-while body clears the alias',
    source:
      'let clock = globalThis.Date;\ndo {\n  clock = { now: 1 };\n} while (maybe);\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:6: Date.now'],
    name: 'reports an effect member read after a switch case clears the alias',
    source:
      'let clock = globalThis.Date;\nswitch (value) {\n  case 1:\n    clock = { now: 1 };\n}\nexport const read = clock.now;\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read on a loop head after a global write',
    source:
      'let clock = { now: 1 };\nclock = globalThis.Date;\nfor (clock of other) {\n  const read = () => clock.now;\n}\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read after a called expression-bodied function',
    source:
      'let clock = globalThis.Date;\nconst reset = () => (clock = { now: 1 });\nreset();\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:3: Date.now'],
    name: 'reports an effect member read after a wrapped assignment target assigns a global',
    source:
      'let clock = { now: 1 };\n(clock as any) = globalThis.Date;\nexport const read = clock.now;\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read after a wrapped assignment target clears the alias',
    source: 'let clock = globalThis.Date;\nclock! = { now: 1 };\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:3: Date.now'],
    name: 'reports an effect member read after a satisfies wrapper on the assignment target',
    source:
      'let clock = { now: 1 };\n(clock satisfies any) = globalThis.Date;\nexport const read = clock.now;\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read after an angle-bracket wrapper on the target',
    source:
      'let clock = globalThis.Date;\n<any>clock = { now: 1 };\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:5: Date.now'],
    name: 'reports an effect member read in the argument of a clearing call',
    source:
      'let clock = globalThis.Date;\nconst reset = () => {\n  clock = { now: 1 };\n};\nreset(clock.now);\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read in a loop after a definite write clears the alias',
    source:
      'let clock = globalThis.Date;\nclock = { now: 1 };\nfor (const item of other) {\n  clock.now;\n}\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read after a function is assigned then called',
    source:
      'let clock = globalThis.Date;\nlet reset;\nreset = () => {\n  clock = { now: 1 };\n};\nreset();\nexport const read = clock.now;\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read after an inner write clears an outer global',
    source:
      'let clock = { now: 1 };\nif (maybe) {\n  clock = globalThis.Date;\n}\nconst read = () => {\n  clock = { now: 2 };\n  return clock.now;\n};\n',
  },
  {
    expected: ['src/pure/decide.ts:8: Math.random'],
    name: 'reports an effect member read through an alias of a value with two globals',
    source:
      'let source = { now: 1 };\nif (maybe) {\n  source = globalThis.Date;\n} else {\n  source = globalThis.Math;\n}\nconst alias = source;\nexport const read = alias.random();\n',
  },
  {
    expected: ['src/pure/decide.ts:6: Date.now'],
    name: 'reports an effect member read after an awaited call assigns a global',
    source:
      'let clock = { now: 1 };\nconst init = () => {\n  clock = globalThis.Date;\n};\nawait init();\nexport const read = clock.now;\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read after an awaited call clears the alias',
    source:
      'let clock = globalThis.Date;\nconst reset = () => {\n  clock = { now: 1 };\n};\nawait reset();\nexport const read = clock.now;\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read after a compound assignment from an alias',
    source:
      'let clock = { now: 1 };\nlet source = globalThis.Date;\nclock ||= source;\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:5: Date.now'],
    name: 'reports an effect member read after a called function literal assigns a global',
    source:
      'let clock = { now: 1 };\n(function () {\n  clock = globalThis.Date;\n})();\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:5: Date.now'],
    name: 'reports an effect member read after a called arrow literal assigns a global',
    source:
      'let clock = { now: 1 };\n(() => {\n  clock = globalThis.Date;\n})();\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:5: Date.now'],
    name: 'reports an effect member read after an awaited async literal assigns a global',
    source:
      'let clock = { now: 1 };\nawait (async function () {\n  clock = globalThis.Date;\n})();\nexport const read = clock.now;\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read after a called function literal clears the alias',
    source:
      'let clock = globalThis.Date;\n(function () {\n  clock = { now: 1 };\n})();\nexport const read = clock.now;\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read after a called arrow literal clears the alias',
    source:
      'let clock = globalThis.Date;\n(() => {\n  clock = { now: 1 };\n})();\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:5: Date.now'],
    name: 'reports an effect member read after an uncalled function literal clears the alias',
    source:
      'let clock = globalThis.Date;\n(function () {\n  clock = { now: 1 };\n});\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:7: Date.now'],
    name: 'reports an effect member read after a conditional call of a literal clears the alias',
    source:
      'let clock = globalThis.Date;\nif (maybe) {\n  (function () {\n    clock = { now: 1 };\n  })();\n}\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:7: Date.now'],
    name: 'reports an effect member read after a nested literal call assigns a global',
    source:
      'let clock = { now: 1 };\n(function () {\n  (() => {\n    clock = globalThis.Date;\n  })();\n})();\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:7: Date.now'],
    name: 'reports an effect member read after a conditional write in a called literal',
    source:
      'let clock = globalThis.Date;\n(function () {\n  if (maybe) {\n    clock = { now: 1 };\n  }\n})();\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:7: Date.now'],
    name: 'reports an effect member read after a literal holds an uncalled clearing function',
    source:
      'let clock = globalThis.Date;\n(function () {\n  const reset = () => {\n    clock = { now: 1 };\n  };\n})();\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:5: Date.now'],
    name: 'reports an effect member read after a called generator literal clears the alias',
    source:
      'let clock = globalThis.Date;\n(function* () {\n  clock = { now: 1 };\n})();\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:5: Date.now'],
    name: 'reports an effect member read after a called generator literal may assign a global',
    source:
      'let clock = { now: 1 };\n(function* () {\n  clock = globalThis.Date;\n})();\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:8: Date.now'],
    name: 'reports an effect member read after a loop iterates a generator',
    source:
      'let clock = { now: 1 };\nfunction* init() {\n  clock = globalThis.Date;\n}\nfor (const item of init()) {\n  item;\n}\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:6: Date.now'],
    name: 'reports an effect member read after a spread iterates a generator',
    source:
      'let clock = { now: 1 };\nfunction* init() {\n  clock = globalThis.Date;\n}\n[...init()];\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:6: Date.now'],
    name: 'reports an effect member read after a called generator clears the alias',
    source:
      'let clock = globalThis.Date;\nfunction* reset() {\n  clock = { now: 1 };\n}\nreset();\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:6: Date.now'],
    name: 'reports an effect member read after a literal writes after an await',
    source:
      'let clock = globalThis.Date;\n(async function () {\n  await tick();\n  clock = { now: 1 };\n})();\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:7: Date.now'],
    name: 'reports an effect member read after a called async function writes after an await',
    source:
      'let clock = globalThis.Date;\nasync function reset() {\n  await tick();\n  clock = { now: 1 };\n}\nreset();\nexport const read = clock.now;\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read after a called async function writes before an await',
    source:
      'let clock = globalThis.Date;\nasync function reset() {\n  clock = { now: 1 };\n  await tick();\n}\nreset();\nexport const read = clock.now;\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read after an awaited async call clears the alias',
    source:
      'let clock = globalThis.Date;\nasync function reset() {\n  await tick();\n  clock = { now: 1 };\n}\nawait reset();\nexport const read = clock.now;\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read after an awaited async literal clears the alias',
    source:
      'let clock = globalThis.Date;\nawait (async function () {\n  await tick();\n  clock = { now: 1 };\n})();\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:9: Date.now'],
    name: 'reports an effect member read after a conditional awaited call clears the alias',
    source:
      'let clock = globalThis.Date;\nasync function reset() {\n  await tick();\n  clock = { now: 1 };\n}\nif (maybe) {\n  await reset();\n}\nexport const read = clock.now;\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read after an awaited synchronous call clears the alias',
    source:
      'let clock = globalThis.Date;\nasync function reset() {\n  clock = { now: 1 };\n}\nasync function outer() {\n  await reset();\n}\nouter();\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:10: Date.now'],
    name: 'reports an effect member read after a call in a suspended async function clears the alias',
    source:
      'let clock = globalThis.Date;\nasync function reset() {\n  clock = { now: 1 };\n}\nasync function outer() {\n  await tick();\n  reset();\n}\nouter();\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:9: Date.now'],
    name: 'reports an effect member read after an await in the call arguments clears the alias',
    source:
      'let clock = globalThis.Date;\nasync function reset(value) {\n  clock = { now: 1 };\n}\nasync function outer() {\n  reset(await tick());\n}\nouter();\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:6: Date.now'],
    name: 'reports an effect member read after a call outside a statement adds a global',
    source:
      'let clock = { now: 1 };\nconst init = () => {\n  clock = globalThis.Date;\n};\nconst value = init();\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:10: Date.now'],
    name: 'reports an effect member read after an unawaited call of an awaited call clears',
    source:
      'let clock = globalThis.Date;\nasync function reset() {\n  await tick();\n  clock = { now: 1 };\n}\nasync function outer() {\n  await reset();\n}\nouter();\nexport const read = clock.now;\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read after an awaited call of an awaited call clears',
    source:
      'let clock = globalThis.Date;\nasync function reset() {\n  await tick();\n  clock = { now: 1 };\n}\nasync function outer() {\n  await reset();\n}\nawait outer();\nexport const read = clock.now;\n',
  },
];

for (const { expected, name, source } of aliasWriteCases) {
  it(`alias write: ${name}`, () => {
    expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual(expected);
  });
}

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

it('reports an inline type specifier as a runtime load', () => {
  const source =
    "import { type Task } from '../tasks.js';\nexport type { Facts } from '../facts.js';\nexport const read = (task: Task) => task;\n";

  expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual([
    'src/pure/decide.ts:1: runtime import of ../tasks.js',
  ]);
});

it('reports a function assigned through a destructured parameter object', () => {
  expect(impurities('src/pure/decide.ts', destructuredEscapingSource(), testRegistry)).toEqual([
    'src/pure/decide.ts:3: assigns a function or class to a property',
  ]);
});

it('does not resolve a function that an import names', () => {
  // The analyzer reads one file, so an imported value has no kind. This case records that limit.
  expect(impurities('src/pure/decide.ts', importedFunctionValueSource(), testRegistry)).toEqual([]);
});

it('reports a function assigned before its function-valued const declaration', () => {
  expect(impurities('src/pure/decide.ts', lateFunctionVariableSource(), testRegistry)).toEqual([
    'src/pure/decide.ts:2: assigns a function or class to a property',
  ]);
});

it('reports a function behind a TypeScript-only wrapper', () => {
  expect(impurities('src/pure/decide.ts', wrappedFunctionPropertySource(), testRegistry)).toEqual([
    'src/pure/decide.ts:2: assigns a function or class to a property',
    'src/pure/decide.ts:3: assigns a function or class to a property',
    'src/pure/decide.ts:4: assigns a function or class to a property',
    'src/pure/decide.ts:5: assigns a function or class to a property',
  ]);
});

it('reports an escape through a TypeScript-only wrapper on an alias', () => {
  expect(impurities('src/pure/decide.ts', wrappedAliasSource(), testRegistry)).toEqual([
    'src/pure/decide.ts:3: assigns a function or class to a property',
  ]);
});

it('reports an escape through a TypeScript-only wrapper on a destructured binding', () => {
  expect(impurities('src/pure/decide.ts', wrappedDestructuredSource(), testRegistry)).toEqual([
    'src/pure/decide.ts:3: assigns a function or class to a property',
  ]);
});

it('reports an escape through a TypeScript-only wrapper on a member', () => {
  expect(impurities('src/pure/decide.ts', wrappedMemberSource(), testRegistry)).toEqual([
    'src/pure/decide.ts:2: assigns a function or class to a property',
  ]);
});

it('reports a function assigned to a var hoisted out of a block', () => {
  expect(impurities('src/pure/decide.ts', hoistedVarFunctionSource(), testRegistry)).toEqual([
    'src/pure/decide.ts:5: assigns a function or class to a property',
  ]);
});

it('reports a function assigned before its hoisted declaration', () => {
  expect(impurities('src/pure/decide.ts', hoistedFunctionPropertySource(), testRegistry)).toEqual([
    'src/pure/decide.ts:2: assigns a function or class to a property',
  ]);
});

it('does not report a function declared in a block that has ended', () => {
  expect(impurities('src/pure/decide.ts', endedBlockFunctionSource(), testRegistry)).toEqual([]);
});

it('does not let a binding leak out of a sibling function', () => {
  expect(impurities('src/pure/decide.ts', siblingFunctionSource(), testRegistry)).toEqual([]);
  expect(impurities('src/pure/decide.ts', siblingBindingSource(), testRegistry)).toEqual([]);
});

const wrappedEffectFindings = [
  'src/pure/decide.ts:1: fetch()',
  'src/pure/decide.ts:2: Date.now',
  'src/pure/decide.ts:3: Math.random',
  'src/pure/decide.ts:4: crypto.randomUUID',
  'src/pure/decide.ts:5: performance.now',
  'src/pure/decide.ts:6: process.env',
];

const wrapperForms: [string, (expression: string) => string][] = [
  ['an as wrapper', (expression) => `(${expression} as unknown as Api)`],
  ['a satisfies wrapper', (expression) => `(${expression} satisfies Api)`],
  ['an angle-bracket wrapper', (expression) => `(<Api>${expression})`],
  ['a non-null wrapper', (expression) => `(${expression}!)`],
  ['a parenthesized wrapper', (expression) => `(${expression})`],
  ['a stack of wrappers', (expression) => `((((${expression} satisfies Api) as unknown) as Api)!)`],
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
