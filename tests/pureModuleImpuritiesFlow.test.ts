import { expect, it } from 'vitest';

import { testRegistry } from './pureModuleHarness.js';
import { impurities } from './pureModuleImpurities.js';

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
  {
    expected: ['src/pure/decide.ts:8: Date.now'],
    name: 'reports an effect member read after a literal writes after a for-await loop',
    source:
      'let clock = globalThis.Date;\n(async function () {\n  for await (const item of items) {\n    item;\n  }\n  clock = { now: 1 };\n})();\nexport const read = clock.now;\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read after an awaited literal writes after a for-await loop',
    source:
      'let clock = globalThis.Date;\nawait (async function () {\n  for await (const item of items) {\n    item;\n  }\n  clock = { now: 1 };\n})();\nexport const read = clock.now;\n',
  },
  {
    expected: ['src/pure/decide.ts:6: Date.now'],
    name: 'reports an effect member read after a literal writes after an await-using declaration',
    source:
      'let clock = globalThis.Date;\n(async function () {\n  await using resource = open();\n  clock = { now: 1 };\n})();\nexport const read = clock.now;\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read after an awaited literal writes after an await-using declaration',
    source:
      'let clock = globalThis.Date;\nawait (async function () {\n  await using resource = open();\n  clock = { now: 1 };\n})();\nexport const read = clock.now;\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read after a literal writes after a plain for-of loop',
    source:
      'let clock = globalThis.Date;\n(function () {\n  for (const item of items) {\n    item;\n  }\n  clock = { now: 1 };\n})();\nexport const read = clock.now;\n',
  },
  {
    expected: [],
    name: 'does not report an effect member read after a literal writes after a plain using declaration',
    source:
      'let clock = globalThis.Date;\n(function () {\n  using resource = open();\n  clock = { now: 1 };\n})();\nexport const read = clock.now;\n',
  },
];

for (const { expected, name, source } of aliasWriteCases) {
  it(`alias write: ${name}`, () => {
    expect(impurities('src/pure/decide.ts', source, testRegistry)).toEqual(expected);
  });
}
