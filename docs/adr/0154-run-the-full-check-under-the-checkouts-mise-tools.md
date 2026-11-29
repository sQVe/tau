# ADR 0154: Run the full check under the checkout's mise tools

**Date**: 2026-11-29\
**Status**: Accepted\
**Related**: [ADR 0105 (Queue full checks per checkout and reuse checks by identity)](./0105-queue-full-checks-per-repository-and-reuse-passing-logs.md)

## Context

A checkout pins its tools in a mise config, such as `mise.toml`. The configured check command names
a tool without a path, and the shell then takes the first binary on `PATH`. That binary can be an
older install than the checkout pins, so the check runs a different tool than the repository
declares. The full check and the mutation check share one spawn, so both show the wrong tool.

## Decision

Run the check command through the checkout's mise config when that config exists and mise is on
`PATH`, and leave the configured command unchanged otherwise. The mise search reads absolute `PATH`
entries only, because a relative entry would resolve against the check's working directory rather
than the caller's.

### Wrap the spawn, not the identity

The configured `argv` stays the check identity that saved records compare, so a record saved before
this change still matches the same tree and command. Only the spawned command and its environment
change. The spawn runs `<mise executable> exec -- <argv...>`.

### Keep mise state and cache in the checkout

The wrapped run sets `MISE_STATE_DIR` and `MISE_CACHE_DIR` under `.tau/mise` in the checkout. Both
folders sit with the other check files, which Git already ignores, so one checkout's mise state does
not mix with another's.

### Trust only the checkout root for the run

`MISE_TRUSTED_CONFIG_PATHS` holds the checkout root and nothing else. One path, no parents and no
globs, so mise reads the config in the checkout that the check runs in. The trust applies to the
spawned process only. Tau writes no trust record of its own, and mise keeps its trust and tracking
records in `MISE_STATE_DIR`, inside the checkout.

### Turn off automatic installation

The wrapped run sets `MISE_AUTO_INSTALL=false` and `MISE_EXEC_AUTO_INSTALL=false`. A check must not
change the tools on the machine or reach the network. When the pinned tool is not installed, mise
warns and runs the tool on `PATH`, which is visible in the log.

### Never redirect the data folder

Tau sets no `MISE_DATA_DIR`, so mise reuses the tools already installed in the global data folder. A
checkout-local data folder would install every pinned tool again for each checkout. The wrapped run
keeps mise's trust and tracking records in `MISE_STATE_DIR`, inside the checkout, so nothing lands
in the user's home folder.

### Run unchanged with a note when mise is missing

When the checkout has a mise config but no mise executable is on `PATH`, the check runs the
configured command unchanged and writes one note as the first log line. A missing mise must not stop
a check that would otherwise run. The note goes to the log and never to a separately captured stdout
file, because the mutation check parses that file.

## Consequences

### Positive

- A check runs the tool version that the checkout pins, not whichever binary comes first on `PATH`.
- Saved passing records keep matching, because the identity still holds the configured command.
- mise state, cache, trust records, and tracking records stay with the checkout, and Tau writes no
  trust record of its own.

### Negative

- The wrapped run trusts the checkout's mise config for that process. A config that a person did not
  review still runs its tools, as `mise exec` would.
- A check whose mise config pins a tool that is not installed runs the `PATH` tool after a warning,
  so the pinned version is not guaranteed.
- A missing mise executable leaves the check on the `PATH` tool, and only the log note shows it.

## Alternatives considered

### Put the mise wrapper in the check identity

Save records under the wrapped command instead of the configured `argv`. Rejected because every
saved passing record would stop matching, and because the wrapper is a property of how a check runs,
not of what the check is.

### Add a config key that turns mise wrapping on or off

Let each repository choose whether checks use mise. Rejected because the checkout's own mise config
already says which tools it needs, and a second switch can disagree with it.

### Fail the check when mise is missing

Refuse to run when the checkout pins tools but mise is not installed. Rejected because it turns a
working check into a failure on a machine that has the tool on `PATH` anyway. The log note names the
degraded run instead.
