import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

import { onTestFinished, expect, it, vi } from 'vitest';

import { createTemporaryRepository } from '../../../tests/gitRepository.js';
import { temporaryDirectory } from '../../../tests/temporaryDirectoryHarness.js';
import { groupState } from '../../process/process.js';
import { defaultIdleLimitMilliseconds, runCheck } from './run.js';

// The tests start Node and shell processes, and the stop cases wait for a process group to end.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

// The stop grace is the only wall clock in a stop, so the tests bound it well inside the test budget.
const testStopGraceMilliseconds = 500;

const waitForGroupExit = async (groupId: number): Promise<void> => {
  while ((await groupState(groupId)) !== 'gone') {
    await new Promise((resolve) => {
      setTimeout(resolve, 10);
    });
  }
};

const writeExecutable = async (path: string, source: string): Promise<void> => {
  await writeFile(path, source, { mode: 0o755 });
};

const runWithPath = (root: string, argv: string[], path: string, output: 'combined' | 'report') => {
  vi.stubEnv('PATH', path);

  onTestFinished(() => {
    vi.unstubAllEnvs();
  });

  return runCheck({
    root,
    argv,
    signal: undefined,
    onStarted: async () => {},
    idleLimitMilliseconds: defaultIdleLimitMilliseconds,
    stopGraceMilliseconds: testStopGraceMilliseconds,
    output,
  });
};

it('returns only after the command group is recorded, even when the command exits first', async () => {
  const root = await createTemporaryRepository(onTestFinished, 'tau-full-check-run-');
  let recorded = false;

  const result = await runCheck({
    root,
    argv: [process.execPath, '-e', ''],
    signal: undefined,
    onStarted: async (groupId) => {
      await waitForGroupExit(groupId);

      // Leaves time for a run that does not wait for the record to return first.
      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });

      recorded = true;
    },
    idleLimitMilliseconds: defaultIdleLimitMilliseconds,
    stopGraceMilliseconds: testStopGraceMilliseconds,
    output: 'combined',
  });

  expect(result.passed).toBe(true);
  expect(recorded).toBe(true);
});

it('settles a cancelled run of a command that cannot spawn without signalling process group zero', async () => {
  const root = await createTemporaryRepository(onTestFinished, 'tau-full-check-run-');
  const killed: unknown[][] = [];

  vi.spyOn(process, 'kill').mockImplementation((...killArguments) => {
    killed.push(killArguments);

    throw Object.assign(new Error('No such process'), { code: 'ESRCH' });
  });

  onTestFinished(() => {
    vi.restoreAllMocks();
  });

  const controller = new AbortController();

  controller.abort();

  const outcome = runCheck({
    root,
    argv: ['tau-no-such-command'],
    signal: controller.signal,
    onStarted: async () => {},
    idleLimitMilliseconds: defaultIdleLimitMilliseconds,
    stopGraceMilliseconds: testStopGraceMilliseconds,
    output: 'combined',
  });

  await expect(outcome).rejects.toThrow('ENOENT');

  // The close event follows the error event.
  await new Promise((resolve) => {
    setTimeout(resolve, 100);
  });

  expect(killed.filter(([processId]) => processId === 0)).toEqual([]);
});

const processIsAlive = (processId: number): boolean => {
  try {
    process.kill(processId, 0);

    return true;
  } catch {
    return false;
  }
};

it('returns only after a background process in the command group has gone', async () => {
  const root = await createTemporaryRepository(onTestFinished, 'tau-full-check-run-');
  const pidFile = join(root, 'background.pid');

  const script = `
    const { spawn } = require('node:child_process');
    const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)'], { stdio: 'ignore' });
    require('node:fs').writeFileSync(${JSON.stringify(pidFile)}, String(child.pid));
    child.unref();
  `;

  const result = await runCheck({
    root,
    argv: [process.execPath, '-e', script],
    signal: undefined,
    onStarted: async () => {},
    idleLimitMilliseconds: defaultIdleLimitMilliseconds,
    stopGraceMilliseconds: testStopGraceMilliseconds,
    output: 'combined',
  });

  const backgroundPid = Number(await readFile(pidFile, 'utf8'));

  expect(result).toMatchObject({ passed: true, exitCode: 0 });
  expect(processIsAlive(backgroundPid)).toBe(false);
});

it('stops a command that prints once and then goes silent, and reports the hang', async () => {
  const root = await createTemporaryRepository(onTestFinished, 'tau-full-check-run-');
  const script = "console.log('summary'); setInterval(() => {}, 1000)";
  const started = Date.now();

  const result = await runCheck({
    root,
    argv: [process.execPath, '-e', script],
    signal: undefined,
    onStarted: async () => {},
    idleLimitMilliseconds: 300,
    stopGraceMilliseconds: testStopGraceMilliseconds,
    output: 'combined',
  });

  expect(result).toMatchObject({ passed: false, idle: true });
  expect(result.tail).toContain('summary');
  expect(Date.now() - started).toBeLessThan(4000);
});

it('does not stop a command that keeps writing output', async () => {
  const root = await createTemporaryRepository(onTestFinished, 'tau-full-check-run-');

  const script =
    "let count = 0; const timer = setInterval(() => { console.log('tick'); if (++count === 12) { clearInterval(timer); } }, 50)";

  const result = await runCheck({
    root,
    argv: [process.execPath, '-e', script],
    signal: undefined,
    onStarted: async () => {},
    idleLimitMilliseconds: 400,
    stopGraceMilliseconds: testStopGraceMilliseconds,
    output: 'combined',
  });

  expect(result).toMatchObject({ passed: true, idle: false });
});

it('keeps separately captured stdout parseable and stderr in the command log', async () => {
  const root = await createTemporaryRepository(onTestFinished, 'tau-full-check-run-');

  const script =
    'process.stdout.write(JSON.stringify({ status: "ok" })); process.stderr.write("diagnostic\\n");';

  const result = await runCheck({
    root,
    argv: [process.execPath, '-e', script],
    signal: undefined,
    onStarted: async () => {},
    idleLimitMilliseconds: 4000,
    stopGraceMilliseconds: testStopGraceMilliseconds,
    output: 'report',
  });

  const stdout: unknown = JSON.parse(await readFile(result.stdoutPath ?? '', 'utf8'));

  expect(result).toMatchObject({ passed: true, idle: false, tail: 'diagnostic' });
  expect(stdout).toEqual({ status: 'ok' });
  expect(await readFile(result.logPath, 'utf8')).toBe('diagnostic\n');
});

// A command that ignores SIGTERM needs the escalation, which is the one wall clock in a stop.
it('stops a command that ignores SIGTERM within the stop grace it is given', async () => {
  const root = await createTemporaryRepository(onTestFinished, 'tau-full-check-run-');
  const started = Date.now();
  let groupId = 0;

  const result = await runCheck({
    root,
    argv: [process.execPath, '-e', "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)"],
    signal: undefined,
    onStarted: async (startedGroupId) => {
      groupId = startedGroupId;

      onTestFinished(() => {
        try {
          process.kill(-startedGroupId, 'SIGKILL');
        } catch {
          // The group has already stopped.
        }
      });
    },
    idleLimitMilliseconds: 300,
    stopGraceMilliseconds: 300,
    output: 'combined',
  });

  expect(result).toMatchObject({ passed: false, idle: true });
  expect(await groupState(groupId)).toBe('gone');

  // The 300 ms grace ends the stop, not the 5 s default.
  expect(Date.now() - started).toBeLessThan(3000);
});

it('refuses a stop grace that is not a positive safe integer', async () => {
  const root = await createTemporaryRepository(onTestFinished, 'tau-full-check-run-');

  const cases = [
    { stopGraceMilliseconds: 0, message: 'got 0.' },
    { stopGraceMilliseconds: -1, message: 'got -1.' },
    { stopGraceMilliseconds: Number.NaN, message: 'got NaN.' },
    { stopGraceMilliseconds: 1.5, message: 'got 1.5.' },
  ];

  for (const { stopGraceMilliseconds, message } of cases) {
    const outcome = runCheck({
      root,
      argv: [process.execPath, '-e', ''],
      signal: undefined,
      onStarted: async () => {},
      idleLimitMilliseconds: 300,
      stopGraceMilliseconds,
      output: 'combined',
    });

    await expect(outcome).rejects.toThrow(message);
  }

  expect(existsSync(join(root, '.tau'))).toBe(false);
});

it('sends no signal to the group after an idle stop returns', async () => {
  const root = await createTemporaryRepository(onTestFinished, 'tau-full-check-run-');
  const realKill = process.kill.bind(process);
  const signalled: unknown[][] = [];

  vi.spyOn(process, 'kill').mockImplementation((...killArguments) => {
    signalled.push(killArguments);

    return realKill(...killArguments);
  });

  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

  onTestFinished(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const result = await runCheck({
    root,
    argv: [process.execPath, '-e', 'setInterval(() => {}, 1000)'],
    signal: undefined,
    onStarted: async () => {},
    idleLimitMilliseconds: 300,
    stopGraceMilliseconds: testStopGraceMilliseconds,
    output: 'combined',
  });

  signalled.length = 0;
  vi.advanceTimersByTime(60_000);

  expect(result.idle).toBe(true);
  expect(signalled).toEqual([]);
});

const miseShim = (pinnedBin: string, invocationFile: string, environmentFile: string): string =>
  `#!/bin/sh
printf '%s\\n' "$0" "$@" > '${invocationFile}'
set | while IFS= read -r line; do case "$line" in MISE_*=*|TAU_CHECK_INHERITED=*) name=\${line%%=*}; value=\${line#*=}; value=\${value#"'"}; value=\${value%"'"}; printf '%s=%s\\n' "$name" "$value" ;; esac; done > '${environmentFile}'
shift 2
PATH='${pinnedBin}':"$PATH" exec "$@"
`;

const pinnedMiseConfig = '[tools]\n"github:sQVe/stomme" = "0.2.12"\n';

const missingMiseNote = (file: string) =>
  `Found ${file} in the checkout, but no mise executable is on PATH. Running the command without mise.`;

const parseEnvironment = (text: string): Record<string, string> => {
  const lines = text.split('\n').filter((line) => line.includes('='));

  const entries = lines.map((line): [string, string] => {
    const separator = line.indexOf('=');

    return [line.slice(0, separator), line.slice(separator + 1)];
  });

  return Object.fromEntries(entries);
};

const miseFixture = async (config: 'file' | 'dotfile' | 'none' | 'directory' | 'loop' = 'file') => {
  const root = await createTemporaryRepository(onTestFinished, 'tau-full-check-mise-');
  const directory = temporaryDirectory(onTestFinished, 'tau-full-check-mise-path-');
  const bin = join(directory, 'bin');
  const olderBin = join(directory, 'older');
  const miseBin = join(directory, 'mise');
  const pinnedBin = join(directory, 'pinned');
  const noExecBin = join(directory, 'no-exec');
  const failingBin = join(directory, 'failing');
  const directoryEntry = join(directory, 'directory-entry');
  const environmentFile = join(directory, 'environment.txt');
  const invocationFile = join(directory, 'invocation.txt');
  const failingMarker = join(directory, 'mise-ran.txt');
  const gitPath = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();

  await writeFile(invocationFile, '');

  for (const path of [bin, olderBin, miseBin, pinnedBin, noExecBin, failingBin, directoryEntry]) {
    await mkdir(path);
  }

  await writeExecutable(join(bin, 'git'), `#!/bin/sh\nexec '${gitPath}' "$@"\n`);
  await writeExecutable(join(bin, 'stomme'), "#!/bin/sh\nprintf 'plain\\n'\n");
  await writeExecutable(join(bin, 'cargo'), '#!/bin/sh\nexec stomme check\n');
  await writeExecutable(join(olderBin, 'stomme'), "#!/bin/sh\nprintf 'old\\n'\nexit 1\n");
  await writeExecutable(join(pinnedBin, 'stomme'), "#!/bin/sh\nprintf 'pinned\\n'\n");

  await writeExecutable(
    join(miseBin, 'mise'),
    miseShim(pinnedBin, invocationFile, environmentFile),
  );

  await writeFile(join(noExecBin, 'mise'), '#!/bin/sh\nexit 0\n', { mode: 0o644 });

  await writeExecutable(
    join(failingBin, 'mise'),
    `#!/bin/sh\nprintf 'ran\\n' > '${failingMarker}'\nexit 1\n`,
  );

  await mkdir(join(directoryEntry, 'mise'));

  const createConfig = {
    file: () => writeFile(join(root, 'mise.toml'), pinnedMiseConfig),
    dotfile: () => writeFile(join(root, '.mise.toml'), pinnedMiseConfig),
    directory: () => mkdir(join(root, 'mise.toml')),
    loop: () => symlink('mise.toml', join(root, 'mise.toml')),
  };

  if (config !== 'none') {
    await createConfig[config]();
  }

  return {
    root,
    bin,
    environmentFile,
    invocationFile,
    failingMarker,
    misePath: join(miseBin, 'mise'),
    wrappedPath: `${miseBin}:${olderBin}:${bin}`,
    noMisePath: `${failingBin}:${bin}`,
    relativePath: `${relative(process.cwd(), failingBin)}:${bin}`,
    directoryPath: `${directoryEntry}:${miseBin}:${bin}`,
    noExecPath: `${noExecBin}:${miseBin}:${bin}`,
  };
};

it('runs the tool that mise pins ahead of an older one on PATH', async () => {
  const { root, misePath, wrappedPath, environmentFile, invocationFile } = await miseFixture();

  // An activated developer shell already exports MISE_* variables.
  vi.stubEnv('MISE_SHELL', 'bash');
  vi.stubEnv('MISE_DATA_DIR', '/activated/mise/data');
  vi.stubEnv('MISE_STATE_DIR', '/inherited/state');
  vi.stubEnv('MISE_CACHE_DIR', '/inherited/cache');
  vi.stubEnv('MISE_TRUSTED_CONFIG_PATHS', '/inherited/trusted');
  vi.stubEnv('MISE_AUTO_INSTALL', 'true');
  vi.stubEnv('TAU_CHECK_INHERITED', 'kept');

  const designed = {
    MISE_AUTO_INSTALL: 'false',
    MISE_CACHE_DIR: join(root, '.tau', 'mise', 'cache'),
    MISE_EXEC_AUTO_INSTALL: 'false',
    MISE_STATE_DIR: join(root, '.tau', 'mise', 'state'),
    MISE_TRUSTED_CONFIG_PATHS: root,
  };

  const inheritedMiseNames = Object.keys(process.env).filter((name) => name.startsWith('MISE_'));
  const result = await runWithPath(root, ['stomme', 'check'], wrappedPath, 'combined');
  const log = await readFile(result.logPath, 'utf8');
  const environment = parseEnvironment(await readFile(environmentFile, 'utf8'));
  const invocation = (await readFile(invocationFile, 'utf8')).trimEnd().split('\n');
  const expectedNames = [...new Set([...inheritedMiseNames, ...Object.keys(designed)])].toSorted();

  const names = Object.keys(environment)
    .filter((name) => name.startsWith('MISE_'))
    .toSorted();

  expect(result.passed).toBe(true);
  expect(log).toContain('pinned');
  expect(log).not.toContain('old');
  expect(invocation).toEqual([misePath, 'exec', '--', 'stomme', 'check']);
  expect(names).toEqual(expectedNames);

  expect(environment).toMatchObject({
    ...designed,
    MISE_DATA_DIR: '/activated/mise/data',
    TAU_CHECK_INHERITED: 'kept',
  });

  expect([
    existsSync(join(root, '.tau', 'mise', 'state')),
    existsSync(join(root, '.tau', 'mise', 'cache')),
  ]).toEqual([true, true]);

  for (const name of inheritedMiseNames) {
    vi.stubEnv(name, undefined);
  }

  const plainResult = await runWithPath(root, ['stomme', 'check'], wrappedPath, 'combined');
  const plainEnvironment = parseEnvironment(await readFile(environmentFile, 'utf8'));

  const plainNames = Object.keys(plainEnvironment)
    .filter((name) => name.startsWith('MISE_'))
    .toSorted();

  expect(plainResult.passed).toBe(true);
  expect(plainNames).toEqual(Object.keys(designed));
  expect(plainEnvironment['MISE_DATA_DIR']).toBeUndefined();
});

// The wrap must reach the child too, or cargo would start the stale stomme earlier on PATH.
it('runs a tool that the configured command starts in a child process from the checkout pin', async () => {
  const { root, misePath, wrappedPath, invocationFile } = await miseFixture();

  const result = await runWithPath(root, ['cargo', 'xtask', 'check'], wrappedPath, 'combined');
  const log = await readFile(result.logPath, 'utf8');
  const invocation = (await readFile(invocationFile, 'utf8')).trimEnd().split('\n');

  expect(result.passed).toBe(true);
  expect(log).toContain('pinned');
  expect(log).not.toContain('old');
  expect(invocation).toEqual([misePath, 'exec', '--', 'cargo', 'xtask', 'check']);
});

it('runs the configured command unchanged and notes a missing mise executable', async () => {
  const { root, bin } = await miseFixture('none');

  await writeFile(join(root, '.tool-versions'), 'github:sQVe/stomme 0.2.10\n');

  const result = await runWithPath(root, ['stomme', 'check'], bin, 'report');
  const log = await readFile(result.logPath, 'utf8');
  const stdout = await readFile(result.stdoutPath ?? '', 'utf8');

  expect(result.passed).toBe(true);
  expect(log.split('\n')[0]).toBe(missingMiseNote('.tool-versions'));
  expect(stdout).toContain('plain');
  expect(stdout).not.toContain('Found');
});

it.each([
  [
    'ignores a mise executable in a relative PATH entry',
    'file',
    'relativePath',
    false,
    missingMiseNote('mise.toml'),
  ],
  ['runs the pinned tool from a .mise.toml config', 'dotfile', 'wrappedPath', true, 'pinned'],
  ['skips a PATH entry that holds a directory named mise', 'file', 'directoryPath', true, 'pinned'],
  ['skips a mise executable without the execute permission', 'file', 'noExecPath', true, 'pinned'],
  ['runs unchanged when the checkout has no mise config', 'none', 'noMisePath', false, 'plain'],
  ['runs unchanged when mise.toml is a directory', 'directory', 'noMisePath', false, 'plain'],
  ['runs unchanged when mise.toml cannot be inspected', 'loop', 'noMisePath', false, 'plain'],
] as const)('%s', async (_name, config, path, wrapped, expectedFirstLine) => {
  const fixture = await miseFixture(config);
  const result = await runWithPath(fixture.root, ['stomme', 'check'], fixture[path], 'combined');
  const log = await readFile(result.logPath, 'utf8');
  const invocation = await readFile(fixture.invocationFile, 'utf8');
  const expectedInvocation = wrapped ? `${fixture.misePath}\nexec\n--\nstomme\ncheck\n` : '';

  expect(result.passed).toBe(true);
  expect(log.split('\n')[0]).toBe(expectedFirstLine);
  expect(log).not.toContain('old');

  expect(invocation).toEqual(expectedInvocation);

  expect(existsSync(fixture.failingMarker)).toBe(false);
  expect(existsSync(join(fixture.root, '.tau', 'mise'))).toBe(wrapped);
});
