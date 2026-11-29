import { expect, it, vi } from 'vitest';

import { runNodeSource } from './nodeSourceHarness.js';

// Each test starts a Node child process.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

it('returns trimmed stdout, stderr, and code 0 when the source succeeds', async () => {
  const result = await runNodeSource(
    "process.stdout.write(' output \\n'); process.stderr.write(' warning \\n');",
  );

  expect(result.stdout).toBe('output');
  expect(result.stderr).toBe('warning');
  expect(result.code).toBe(0);
});

it('returns the exit code and stderr when the source exits nonzero', async () => {
  const result = await runNodeSource(
    "process.stdout.write(' partial output \\n'); process.stderr.write('source failed'); process.exitCode = 3;",
  );

  expect(result.stdout).toBe('partial output');
  expect(result.stderr).toContain('source failed');
  expect(result.code).toBe(3);
});

it('falls back to the failure message when stderr holds only whitespace', async () => {
  const result = await runNodeSource(
    "const marker = 'tau-node-source-whitespace'; process.stderr.write(' \\n'); process.exitCode = 3;",
  );

  expect(result.stderr).toContain('tau-node-source-whitespace');
  expect(result.stderr).toBe(result.stderr.trim());
  expect(result.code).toBe(3);
});

it('reports a kill signal when the source outlives its deadline', async () => {
  const result = await runNodeSource('setInterval(() => {}, 1000);', 100);

  expect(result.code).toBeUndefined();
  expect(result.stderr).toContain('(killed by SIGTERM)');
});

it('names the cause in stderr when the call fails without stderr text', async () => {
  const result = await runNodeSource('a\0b');

  expect(result.stdout).toBe('');
  expect(result.stderr).toContain('must be a string without null bytes');
  expect(result.code).toBeUndefined();
});
