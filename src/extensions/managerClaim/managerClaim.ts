import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

import { piExec } from '../../command.js';
import { claimManagerOnStart, releaseManagerClaim } from './hold.js';

export default function managerClaimExtension(pi: ExtensionAPI): void {
  const exec = piExec(pi);

  pi.on('session_start', (event, context) => claimManagerOnStart(event, context, exec));
  pi.on('session_shutdown', (event) => releaseManagerClaim(event.reason));
}
