import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { errorMessage } from '../src/errors.ts';

export interface NodeSourceResult {
  stdout: string;
  stderr: string;
  code: number | undefined;
  signal: string | undefined;
}

const executeFile = promisify(execFile);

// A source that never settles must be killed instead of outliving its test.
const sourceTimeout = 20_000;

// A failing source must still report its output and cause, so this never throws.
const readFailure = (error: unknown): NodeSourceResult => {
  if (typeof error !== 'object' || error === null) {
    return { stdout: '', stderr: errorMessage(error).trim(), code: undefined, signal: undefined };
  }

  const { stdout, stderr, code, signal } = error as {
    stdout?: unknown;
    stderr?: unknown;
    code?: unknown;
    signal?: unknown;
  };

  const trimmedStderr = typeof stderr === 'string' ? stderr.trim() : '';
  const message = trimmedStderr === '' ? errorMessage(error).trim() : trimmedStderr;

  return {
    stdout: typeof stdout === 'string' ? stdout.trim() : '',
    stderr: message,
    code: typeof code === 'number' ? code : undefined,
    signal: typeof signal === 'string' ? signal : undefined,
  };
};

export const runNodeSource = async (
  source: string,
  deadline = sourceTimeout,
): Promise<NodeSourceResult> => {
  try {
    const { stdout, stderr } = await executeFile(
      process.execPath,
      ['--input-type=module', '--eval', source],
      { timeout: deadline, killSignal: 'SIGKILL' },
    );

    return { stdout: stdout.trim(), stderr: stderr.trim(), code: 0, signal: undefined };
  } catch (error) {
    return readFailure(error);
  }
};
