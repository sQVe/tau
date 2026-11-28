/**
 * pi-web-access reads its configuration from PI_CODING_AGENT_DIR, falling back to
 * ~/.pi/web-search.json. Call this only in a test where no session helper runs, because a session
 * helper sets PI_CODING_AGENT_DIR for its session and restores it at shutdown.
 */
export const isolateWebAccessConfig = (
  agentDirectory: string,
  registerCleanup: (restore: () => void) => void,
): void => {
  const previousAgentDirectory = process.env.PI_CODING_AGENT_DIR;

  process.env.PI_CODING_AGENT_DIR = agentDirectory;

  registerCleanup(() => {
    if (previousAgentDirectory === undefined) {
      delete process.env.PI_CODING_AGENT_DIR;
    } else {
      process.env.PI_CODING_AGENT_DIR = previousAgentDirectory;
    }
  });
};
