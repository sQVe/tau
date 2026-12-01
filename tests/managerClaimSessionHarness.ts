import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { fauxProvider } from '@earendil-works/pi-ai';
import { SessionManager } from '@earendil-works/pi-coding-agent';
import type {
  ExtensionAPI,
  ExtensionUIContext,
  SessionStartEvent,
} from '@earendil-works/pi-coding-agent';
import type { TestContext } from 'vitest';

import managerClaimExtension from '../src/extensions/managerClaim/managerClaim.js';
import { createPiSession } from './piSession.js';

type Cleanup = TestContext['onTestFinished'];
type PiSession = Awaited<ReturnType<typeof createPiSession>>['session'];
type SessionMode = NonNullable<Parameters<PiSession['bindExtensions']>[0]>['mode'];

export interface ClaimSession {
  session: PiSession;
  binding: Promise<void>;
  notices: { message: string; type: string | undefined }[];
  shutdowns: string[];
  laterCalls: string[];
}

export interface ClaimSessionOptions {
  cwd: string;
  agentDirectory: string;
  mode?: SessionMode;
  reason?: SessionStartEvent['reason'];
}

export const agentDirectoryOf = (root: string): string => {
  const agentDirectory = join(root, 'agent');

  mkdirSync(agentDirectory, { recursive: true });

  return agentDirectory;
};

export const startClaimSession = async (
  onTestFinished: Cleanup,
  options: ClaimSessionOptions,
): Promise<ClaimSession> => {
  const notices: ClaimSession['notices'] = [];
  const shutdowns: string[] = [];
  const laterCalls: string[] = [];

  const laterExtension = (pi: ExtensionAPI): void => {
    pi.on('session_start', () => {
      laterCalls.push('session_start');
    });
  };

  const { session, extensionsResult } = await createPiSession(onTestFinished, {
    cwd: options.cwd,
    agentDirectory: options.agentDirectory,
    providers: [fauxProvider()],
    extensionFactories: [managerClaimExtension, laterExtension],
    sessionManager: SessionManager.inMemory(options.cwd),
    ...(options.reason === undefined
      ? {}
      : { sessionStartEvent: { type: 'session_start', reason: options.reason } }),
  });

  if (extensionsResult.errors.length > 0) {
    throw new Error(`Extensions failed to load: ${JSON.stringify(extensionsResult.errors)}`);
  }

  const uiContext = {
    notify: (message: string, type?: string) => {
      notices.push({ message, type });
    },
  } as unknown as ExtensionUIContext;

  const binding = session.bindExtensions({
    uiContext,
    mode: options.mode ?? 'tui',
    shutdownHandler: () => {
      shutdowns.push('shutdown');
    },
    onError: () => undefined,
  });

  return { session, binding, notices, shutdowns, laterCalls };
};
