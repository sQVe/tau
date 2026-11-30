import { mkdirSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';

import type { ToolCallEvent, ToolCallEventResult } from '@earendil-works/pi-coding-agent';
import { expect, onTestFinished, vi } from 'vitest';

import { commitGuardReason, guardToolCall } from '../guard.js';

export const guard = (event: ToolCallEvent, cwd = process.cwd()): ToolCallEventResult | undefined =>
  guardToolCall(event, { cwd });

// The lint rule accepts this name as an assertion, so each test keeps one call.
export const expectOutcome = (event: ToolCallEvent, cwd = process.cwd()): void => {
  expect(guard(event, cwd)).toEqual({ block: true, reason: commitGuardReason });
};

export const permissionsNotEnforced = process.getuid?.() === 0 || process.platform === 'win32';

export const writeScript = (directory: string, name: string, text: string): string => {
  const path = join(directory, name);

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);

  return path;
};

export const referencesTo = (names: string[]): string =>
  names.map((name) => `sh ${name}`).join('; ');

export const withEnvironment = (variable: string, value: string): void => {
  vi.stubEnv(variable, value);

  onTestFinished(() => {
    vi.unstubAllEnvs();
  });
};

export const withExactPath = (...entries: string[]): void => {
  withEnvironment('PATH', entries.join(delimiter));
};
