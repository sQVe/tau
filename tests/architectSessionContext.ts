import type { ExtensionContext } from '@earendil-works/pi-coding-agent';
import { vi } from 'vitest';
import type { Mock } from 'vitest';

interface SessionContext {
  context: ExtensionContext;
  notify: Mock<(message: string, level?: string) => void>;
  shutdown: Mock<() => void>;
}

// The context Pi passes a visible architect session in cwd.
export const sessionContext = (cwd: string): SessionContext => {
  const notify = vi.fn<(message: string, level?: string) => void>();
  const shutdown = vi.fn<() => void>();

  const context = {
    cwd,
    ui: { notify },
    shutdown,
    isProjectTrusted: () => true,
    sessionManager: {
      getSessionFile: () => '/sessions/architect.jsonl',
      getSessionId: () => 'session-architect',
    },
  } as unknown as ExtensionContext;

  return { context, notify, shutdown };
};
