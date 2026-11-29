export const testRegistry = ['src/pure/decide.ts', 'src/pure/rules.ts'];

export const wrapperForms: [string, (expression: string) => string][] = [
  ['an as wrapper', (expression) => `(${expression} as unknown as Api)`],
  ['a satisfies wrapper', (expression) => `(${expression} satisfies Api)`],
  ['an angle-bracket wrapper', (expression) => `(<Api>${expression})`],
  ['a non-null wrapper', (expression) => `(${expression}!)`],
  ['a parenthesized wrapper', (expression) => `(${expression})`],
  ['a stack of wrappers', (expression) => `((((${expression} satisfies Api) as unknown) as Api)!)`],
];
