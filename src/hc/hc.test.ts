import { afterEach, expect, it, vi } from 'vitest';

import { createHcFake } from '../../tests/hcFake.js';
import type { HcFake } from '../../tests/hcFake.js';
import {
  HcError,
  currentHcSession,
  currentTerminalAddress,
  foregroundArgv,
  get,
  kill,
  label,
  ls,
  readCurrentTerminal,
  readForeground,
  readTerminalForeground,
  rm,
  run,
  wait,
} from './hc.js';
import type { HcRuntime } from './hc.js';

const terminal = {
  address: 't7',
  state: 'live',
  labels: { role: 'worker' },
};

const notFound = JSON.stringify({
  error: { kind: 'not_found', message: 'gone', hint: 'check the address' },
});

const runtimeOf = (fake: HcFake): HcRuntime => ({
  exec: fake.exec,
  connect: fake.connect,
  cwd: '/repository',
});

const inheritedTerminalAddress = currentTerminalAddress();

afterEach(() => {
  vi.unstubAllEnvs();
});

it('returns the terminal a get command parsed and starts no connection', async () => {
  const fake = createHcFake();

  fake.reply('get', JSON.stringify(terminal));

  const result = await get(runtimeOf(fake), 't7');

  expect(result.address).toBe('t7');
  expect(result.labels).toEqual({ role: 'worker' });
  expect(fake.calls).toHaveLength(1);
  expect(fake.connectCalls).toHaveLength(0);
});

it('reads the foreground argv of a terminal', async () => {
  const fake = createHcFake();

  fake.reply(
    'get',
    JSON.stringify({
      ...terminal,
      foreground: { pid: 1, name: 'pi', argv: ['pi', '--model', 'a/b'], cwd: '/repository' },
    }),
  );

  expect(await foregroundArgv(runtimeOf(fake), 't7')).toEqual(['pi', '--model', 'a/b']);
});

it('reads no foreground argv from a terminal without a foreground', async () => {
  const fake = createHcFake();

  fake.reply('get', JSON.stringify({ ...terminal, foreground: null }));

  expect(await foregroundArgv(runtimeOf(fake), 't7')).toBeUndefined();
});

it('reads no foreground argv from a terminal that is not registered yet', async () => {
  const fake = createHcFake();

  fake.fail('get', notFound, 3);

  expect(await foregroundArgv(runtimeOf(fake), 't7')).toBeUndefined();
});

it('reads the foreground of a terminal with its argv and cwd', async () => {
  const fake = createHcFake();

  fake.reply(
    'get',
    JSON.stringify({
      ...terminal,
      foreground: { pid: 1, name: 'pi', argv: ['pi', '--model', 'a/b'], cwd: '/repository' },
    }),
  );

  expect(await readForeground(runtimeOf(fake), 't7')).toEqual({
    pid: 1,
    name: 'pi',
    argv: ['pi', '--model', 'a/b'],
    cwd: '/repository',
  });
});

it('passes the foreground read timeout to exec', async () => {
  const fake = createHcFake();

  fake.reply('get', JSON.stringify({ ...terminal, foreground: null }));

  await readForeground(runtimeOf(fake), 't7', { timeout: 5000 });

  expect(fake.calls[0]?.timeout).toBe(5000);
});

it('reports a terminal that hc cannot find as missing', async () => {
  const fake = createHcFake();

  fake.fail('get', notFound, 3);

  expect(await readTerminalForeground(runtimeOf(fake), 't7')).toEqual({ kind: 'missing-terminal' });
});

it('reports the foreground of a terminal that has one', async () => {
  const fake = createHcFake();
  const foreground = { pid: 1, name: 'pi', argv: ['pi'], cwd: '/repository' };

  fake.reply('get', JSON.stringify({ ...terminal, foreground }));

  expect(await readTerminalForeground(runtimeOf(fake), 't7')).toEqual({
    kind: 'foreground',
    foreground,
  });
});

it('reports a terminal without a foreground process as a read', async () => {
  const fake = createHcFake();

  fake.reply('get', JSON.stringify({ ...terminal, foreground: null }));

  expect(await readTerminalForeground(runtimeOf(fake), 't7')).toEqual({
    kind: 'foreground',
    foreground: undefined,
  });
});

it('keeps a foreground read failure that is not a missing terminal', async () => {
  const fake = createHcFake();

  fake.reply('get', 'not-json');

  const failure = await foregroundArgv(runtimeOf(fake), 't7').catch((error: unknown) => error);

  expect(failure).toBeInstanceOf(HcError);
  expect(failure).toMatchObject({ name: 'HcError', kind: 'malformed' });
});

const abortedExecError = (): Error => {
  const error = new Error('The operation was aborted');

  error.name = 'AbortError';

  return error;
};

it('reports an exec aborted by the runtime signal as an aborted HcError', async () => {
  const fake = createHcFake();

  const runtime: HcRuntime = {
    exec: () => Promise.reject(abortedExecError()),
    connect: fake.connect,
    cwd: '/repository',
  };

  const failure = await get(runtime, 't7').catch((error: unknown) => error);

  expect(failure).toBeInstanceOf(HcError);
  expect(failure).toMatchObject({ name: 'HcError', kind: 'aborted' });
});

it('passes the runtime signal to exec', async () => {
  const fake = createHcFake();
  const controller = new AbortController();

  fake.reply('get', JSON.stringify(terminal));

  await get({ ...runtimeOf(fake), signal: controller.signal }, 't7');

  expect(fake.calls[0]?.signal).toBe(controller.signal);
});

it('keeps a not_found from get as an HcError with its exit code', async () => {
  const fake = createHcFake();

  fake.fail('get', notFound, 3);

  const failure = await get(runtimeOf(fake), 't7').catch((error: unknown) => error);

  expect(failure).toBeInstanceOf(HcError);
  expect(failure).toMatchObject({ name: 'HcError', kind: 'not_found', exitCode: 3 });
  expect(fake.calls).toHaveLength(1);
  expect(fake.connectCalls).toHaveLength(0);
});

it('rejects malformed get evidence', async () => {
  const fake = createHcFake();

  fake.reply('get', 'not-json');

  const failure = await get(runtimeOf(fake), 't7').catch((error: unknown) => error);

  expect(failure).toBeInstanceOf(HcError);
  expect(failure).toMatchObject({ name: 'HcError', kind: 'malformed' });
  expect(fake.calls).toHaveLength(1);
  expect(fake.connectCalls).toHaveLength(0);
});

it('turns a rejected exec into a spawn_failed HcError', async () => {
  const fake = createHcFake();

  const runtime: HcRuntime = {
    exec: () => Promise.reject(new Error('spawn E2BIG')),
    connect: fake.connect,
    cwd: '/repository',
  };

  const failure = await get(runtime, 't7').catch((error: unknown) => error);

  expect(failure).toBeInstanceOf(HcError);
  expect(failure).toMatchObject({ name: 'HcError', kind: 'spawn_failed' });
});

it('fails a command the fake was not set up for', async () => {
  const fake = createHcFake();

  await expect(ls(runtimeOf(fake))).rejects.toMatchObject({
    name: 'HcError',
    kind: 'failed',
    exitCode: 1,
    message: 'hc ls failed: unknown command: ls',
  });
});

it('passes the run options as command flags', async () => {
  const fake = createHcFake();

  fake.reply('run', JSON.stringify(terminal));

  await run(runtimeOf(fake), {
    argv: ['pi', '--model', 'x'],
    name: 'worker',
    cwd: '/working',
    labels: { role: 'probe' },
    noParent: true,
    background: true,
  });

  expect(fake.calls[0]?.commandArguments).toEqual([
    'run',
    '--json',
    '--name',
    'worker',
    '--cwd',
    '/working',
    '--no-parent',
    '--bg',
    '--label',
    'role=probe',
    '--',
    'pi',
    '--model',
    'x',
  ]);
});

it('separates an argv that starts with dashes from the run flags', async () => {
  const fake = createHcFake();

  fake.reply('run', JSON.stringify(terminal));

  await run(runtimeOf(fake), { argv: ['--version'] });

  expect(fake.calls[0]?.commandArguments).toEqual(['run', '--json', '--', '--version']);
});

it('passes --no-notify only when notifications are turned off', async () => {
  const fake = createHcFake();

  fake.reply('run', JSON.stringify(terminal));

  await run(runtimeOf(fake), { argv: ['tuicr'], notify: false });
  await run(runtimeOf(fake), { argv: ['tuicr'] });

  expect(fake.calls.map((call) => call.commandArguments)).toEqual([
    ['run', '--json', '--no-notify', '--', 'tuicr'],
    ['run', '--json', '--', 'tuicr'],
  ]);
});

it('passes --all only when all terminals are requested', async () => {
  const fake = createHcFake();

  fake.reply('ls', JSON.stringify({ terminals: [] }));

  await ls(runtimeOf(fake), { all: true });
  await ls(runtimeOf(fake));

  expect(fake.calls.map((call) => call.commandArguments)).toEqual([
    ['ls', '--json', '--all'],
    ['ls', '--json'],
  ]);
});

it('passes the run timeout to the exec options only when one is requested', async () => {
  const fake = createHcFake();

  fake.reply('run', JSON.stringify({ address: 't7', state: 'live' }));

  await run(runtimeOf(fake), { argv: ['pi'], execTimeoutMilliseconds: 30_000 });
  await run(runtimeOf(fake), { argv: ['pi'] });

  expect(fake.calls[0]?.timeout).toBe(30_000);
  expect(fake.calls[1]).not.toHaveProperty('timeout');
});

it('separates a get terminal that starts with a dash from the flags', async () => {
  const fake = createHcFake();

  fake.reply('get', JSON.stringify(terminal));

  await get(runtimeOf(fake), '-t7');

  expect(fake.calls[0]?.commandArguments).toEqual(['get', '--json', '--', '-t7']);
});

it('passes the wait output and timeout flags before the terminal', async () => {
  const fake = createHcFake();

  fake.reply(
    'wait',
    JSON.stringify({ terminal: 't7', ended: false, reason: 'timeout', turn: 4, children: [] }),
  );

  const result = await wait(runtimeOf(fake), 't7', { output: 'screen', timeout: 30 });

  expect(result.reason).toBe('timeout');

  expect(fake.calls[0]?.commandArguments).toEqual([
    'wait',
    '--json',
    '--output',
    'screen',
    '--timeout',
    '30',
    '--',
    't7',
  ]);
});

it('separates a wait terminal that starts with a dash from the flags', async () => {
  const fake = createHcFake();

  fake.reply(
    'wait',
    JSON.stringify({ terminal: '-t7', ended: true, reason: 'exit', turn: 1, children: [] }),
  );

  await wait(runtimeOf(fake), '-t7');

  expect(fake.calls[0]?.commandArguments).toEqual(['wait', '--json', '--', '-t7']);
});

it('kills the terminal and returns it', async () => {
  const fake = createHcFake();

  fake.reply('kill', JSON.stringify(terminal));

  const result = await kill(runtimeOf(fake), 't7');

  expect(result.address).toBe('t7');
  expect(fake.calls[0]?.commandArguments).toEqual(['kill', '--json', '--', 't7']);
});

it('separates a kill terminal that starts with a dash from the flags', async () => {
  const fake = createHcFake();

  fake.reply('kill', JSON.stringify({ ...terminal, address: '-t7' }));

  await kill(runtimeOf(fake), '-t7');

  expect(fake.calls[0]?.commandArguments).toEqual(['kill', '--json', '--', '-t7']);
});

it('removes the terminal and returns the removed address', async () => {
  const fake = createHcFake();

  fake.reply('rm', JSON.stringify({ removed: 't7' }));

  const result = await rm(runtimeOf(fake), 't7');

  expect(result.removed).toBe('t7');
  expect(fake.calls[0]?.commandArguments).toEqual(['rm', '--json', '--', 't7']);
});

it('separates an rm terminal that starts with a dash from the flags', async () => {
  const fake = createHcFake();

  fake.reply('rm', JSON.stringify({ removed: '-t7' }));

  await rm(runtimeOf(fake), '-t7');

  expect(fake.calls[0]?.commandArguments).toEqual(['rm', '--json', '--', '-t7']);
});

it('separates label assignments that start with dashes from the terminal', async () => {
  const fake = createHcFake();

  fake.reply('label', JSON.stringify(terminal));

  await label(runtimeOf(fake), 't7', { '-role': 'worker' });

  expect(fake.calls[0]?.commandArguments).toEqual(['label', '--json', '--', 't7', '-role=worker']);
});

it('returns undefined for an empty terminal address', () => {
  vi.stubEnv('HC_TERMINAL_ID', '');

  expect(currentTerminalAddress()).toBeUndefined();
});

it('returns undefined for an empty hc session', () => {
  vi.stubEnv('HC_SESSION', '');

  expect(currentHcSession()).toBeUndefined();
});

it('returns undefined for an unset hc session', () => {
  vi.stubEnv('HC_SESSION', undefined);

  expect(currentHcSession()).toBeUndefined();
});

it('returns the hc session when it is set', () => {
  vi.stubEnv('HC_SESSION', 'tau-test-session');

  expect(currentHcSession()).toBe('tau-test-session');
});

it('returns undefined for an unset terminal address', () => {
  vi.stubEnv('HC_TERMINAL_ID', undefined);

  expect(currentTerminalAddress()).toBeUndefined();
});

it('returns the terminal address when it is set', () => {
  vi.stubEnv('HC_TERMINAL_ID', 't7');

  expect(currentTerminalAddress()).toBe('t7');
});

it('restores the terminal address the file inherited', () => {
  expect(currentTerminalAddress()).toBe(inheritedTerminalAddress);
});

it('reads the current terminal and its labels when the address is set', async () => {
  vi.stubEnv('HC_TERMINAL_ID', 't7');

  const fake = createHcFake();

  fake.reply('get', JSON.stringify(terminal));

  const result = await readCurrentTerminal(runtimeOf(fake));

  expect(result?.address).toBe('t7');
  expect(result?.labels).toEqual({ role: 'worker' });
  expect(fake.calls).toHaveLength(1);
  expect(fake.connectCalls).toHaveLength(0);
});

it('does not read when the terminal address is empty', async () => {
  vi.stubEnv('HC_TERMINAL_ID', '');

  const fake = createHcFake();

  expect(await readCurrentTerminal(runtimeOf(fake))).toBeUndefined();
  expect(fake.calls).toHaveLength(0);
  expect(fake.connectCalls).toHaveLength(0);
});

it('does not read when the terminal address is unset', async () => {
  vi.stubEnv('HC_TERMINAL_ID', undefined);

  const fake = createHcFake();

  expect(await readCurrentTerminal(runtimeOf(fake))).toBeUndefined();
  expect(fake.calls).toHaveLength(0);
  expect(fake.connectCalls).toHaveLength(0);
});

it('keeps a not_found from the current terminal read as an HcError', async () => {
  vi.stubEnv('HC_TERMINAL_ID', 't7');

  const fake = createHcFake();

  fake.fail('get', notFound, 3);

  const failure = await readCurrentTerminal(runtimeOf(fake)).catch((error: unknown) => error);

  expect(failure).toBeInstanceOf(HcError);
  expect(failure).toMatchObject({ name: 'HcError', kind: 'not_found' });
  expect(fake.calls).toHaveLength(1);
  expect(fake.connectCalls).toHaveLength(0);
});

it('rejects malformed evidence for the current terminal', async () => {
  vi.stubEnv('HC_TERMINAL_ID', 't7');

  const fake = createHcFake();

  fake.reply('get', 'not-json');

  await expect(readCurrentTerminal(runtimeOf(fake))).rejects.toMatchObject({
    name: 'HcError',
    kind: 'malformed',
  });

  expect(fake.calls).toHaveLength(1);
  expect(fake.calls[0]?.commandArguments).toEqual(['get', '--json', '--', 't7']);
  expect(fake.connectCalls).toHaveLength(0);
});
