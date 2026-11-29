import { execFile, spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

import { expect, it } from 'vitest';

import { temporaryDirectory } from './temporaryDirectoryHarness.js';

interface ChildResult {
  stdout: string;
  stderr: string;
  code: number | undefined;
}

const harnessUrl = pathToFileURL(join(import.meta.dirname, 'temporaryDirectoryHarness.ts')).href;

const readFailure = (error: unknown): ChildResult => {
  if (typeof error !== 'object' || error === null) {
    return { stdout: '', stderr: String(error), code: undefined };
  }

  const { stdout, stderr, code } = error as Record<string, unknown>;

  return {
    stdout: typeof stdout === 'string' ? stdout.trim() : '',
    stderr: typeof stderr === 'string' ? stderr : '',
    code: typeof code === 'number' ? code : undefined,
  };
};

const runChild = async (source: string): Promise<ChildResult> => {
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [
      '--input-type=module',
      '--eval',
      source,
    ]);

    return { stdout: stdout.trim(), stderr, code: 0 };
  } catch (error) {
    return readFailure(error);
  }
};

const unremovableDirectory = 'tau-harness-unremovable-\0path';

const startChild = async (source: string): Promise<{ child: ChildProcess; directory: string }> => {
  const child = spawn(process.execPath, ['--input-type=module', '--eval', source], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const directory = await new Promise<string>((resolve, reject) => {
    let output = '';

    child.stdout.setEncoding('utf8');

    child.stdout.on('data', (chunk: string) => {
      output += chunk;

      if (output.includes('\n')) {
        resolve(output.trim());
      }
    });

    child.once('error', reject);

    child.once('exit', (code) => {
      reject(new Error(`Child exited before it reported its directory: ${String(code)}`));
    });
  });

  return { child, directory };
};

it('removes the directory when the registered cleanup runs', () => {
  const cleanups: (() => void)[] = [];

  const directory = temporaryDirectory((cleanup) => cleanups.push(cleanup), 'tau-harness-');

  expect(existsSync(directory)).toBe(true);

  for (const cleanup of cleanups) {
    cleanup();
  }

  expect(existsSync(directory)).toBe(false);
});

it('removes a tracked directory when the process exits before cleanup runs', async ({
  onTestFinished,
}) => {
  const { stdout: directory } = await runChild(
    `import { temporaryDirectory } from ${JSON.stringify(harnessUrl)}; process.stdout.write(temporaryDirectory(() => {}, 'tau-harness-exit-'));`,
  );

  onTestFinished(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  expect(existsSync(directory)).toBe(false);
});

it('reports a tracked directory it cannot remove without failing the process', async () => {
  const { stderr, code } = await runChild(
    `import { trackTemporaryDirectory } from ${JSON.stringify(harnessUrl)}; trackTemporaryDirectory(${JSON.stringify(unremovableDirectory)});`,
  );

  expect(code).toBe(0);
  expect(stderr).toContain('tau-harness-unremovable-');
  expect(stderr).toContain('ERR_INVALID_ARG_VALUE');
});

it('removes a real tracked directory when another tracked directory fails', async ({
  onTestFinished,
}) => {
  const { stdout: directory, code } = await runChild(
    `import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { trackTemporaryDirectory } from ${JSON.stringify(harnessUrl)}; const directory = mkdtempSync(join(tmpdir(), 'tau-harness-kept-')); trackTemporaryDirectory(${JSON.stringify(unremovableDirectory)}); trackTemporaryDirectory(directory); process.stdout.write(directory);`,
  );

  onTestFinished(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  expect(code).toBe(0);
  expect(directory).not.toBe('');
  expect(existsSync(directory)).toBe(false);
});

it('removes a tracked directory when another process sends SIGTERM', async ({ onTestFinished }) => {
  const { child, directory } = await startChild(
    `import { temporaryDirectory } from ${JSON.stringify(harnessUrl)}; const directory = temporaryDirectory(() => {}, 'tau-harness-signal-'); process.stdout.write(directory + '\\n'); setInterval(() => {}, 1000);`,
  );

  onTestFinished(() => {
    child.kill('SIGKILL');
    rmSync(directory, { recursive: true, force: true });
  });

  const exited = new Promise<NodeJS.Signals | null>((resolve) => {
    child.once('exit', (_code, signal) => {
      resolve(signal);
    });
  });

  child.kill('SIGTERM');

  expect(await exited).toBe('SIGTERM');
  expect(existsSync(directory)).toBe(false);
});
