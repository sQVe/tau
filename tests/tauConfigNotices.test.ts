import type { ExtensionContext } from '@earendil-works/pi-coding-agent';
import { expect, it, vi } from 'vitest';

import { notifyOnce } from '../src/config/config.js';
import type { ConfigWarnings } from '../src/config/config.js';
import tauRegistration from '../src/tau/tau.js';
import { fakeExtensionApi } from './extensionApi.js';

// Every feature may report config notices in its own session_start handler, so Tau must forget the
// previous session's notices before any of them runs.
it('forgets config notices in the first session_start handler after the session lock', async () => {
  const fake = fakeExtensionApi();

  await tauRegistration(fake.pi);

  const notify = vi.fn<ConfigWarnings['notify']>();
  const ui: ConfigWarnings = { notify };
  const context = { ui } as unknown as ExtensionContext;
  const starts = fake.handlers.get('session_start') ?? [];
  // The session lock and manager claim handlers come first, so a refused session runs no other
  // handler.
  const reset = starts[2];

  const report = () => {
    notifyOnce(ui, '/agent/tau.json', 'bogusKey', 'unknown key', 'warning');
  };

  report();
  report();
  await reset?.({} as never, context);
  report();

  expect(notify).toHaveBeenCalledTimes(2);
});
