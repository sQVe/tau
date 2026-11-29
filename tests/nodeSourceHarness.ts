import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { errorMessage } from '../src/errors.ts';

export interface NodeSourceResult {
  stdout: string;
  stderr: string;
  code: number | undefined;
}

const executeFile = promisify(execFile);

// A failing source must still report its output and cause, so this never throws.
const readFailure = (error: unknown): NodeSourceResult => {
  if (typeof error !== 'object' || error === null) {
    return { stdout: '', stderr: errorMessage(error), code: undefined };
  }

  const { stdout, stderr, code } = error as {
    stdout?: unknown;
    stderr?: unknown;
    code?: unknown;
  };

  const stderrText = typeof stderr === 'string' && stderr !== '' ? stderr : errorMessage(error);

  return {
    stdout: typeof stdout === 'string' ? stdout.trim() : '',
    stderr: stderrText,
    code: typeof code === 'number' ? code : undefined,
  };
};

export const runNodeSource = async (source: string): Promise<NodeSourceResult> => {
  try {
    const { stdout, stderr } = await executeFile(process.execPath, [
      '--input-type=module',
      '--eval',
      source,
    ]);

    return { stdout: stdout.trim(), stderr, code: 0 };
  } catch (error) {
    return readFailure(error);
  }
};
