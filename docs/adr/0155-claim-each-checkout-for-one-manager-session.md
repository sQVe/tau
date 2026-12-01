# ADR 0155: Claim each checkout for one manager session

**Date**: 2026-12-01\
**Status**: Accepted\
**Related**: [ADR 0090 (Own each workstream with one worktree)](./0090-own-each-workstream-with-one-worktree.md),
[ADR 0125 (Run workers as hc children with assignment files)](./0125-run-workers-as-hc-children-with-assignment-files.md)

## Context

ADR 0090 gives each workstream one worktree, and the owner wants one Herdr space per worktree with
one session in charge of it. Then a glance at Herdr or Koja shows what runs and what waits.

That rule lived only in prose, and it did not hold. Sessions piled up as tabs, one per verify, fix,
or closure round of one piece of work, and spaces pointed at folders that did not match them. The
causes were in the rules and the tools:

- The workflow rules made a new session in a new tab the normal next step, and told the bare-root
  session to restart a blocked session instead of answering it.
- `handover start` could only create a session. When a checkout already had a space, its refusal
  told the caller how to open another tab there.
- No code tied a checkout to one session, so nothing stopped a second one.

## Decision

Each checkout has at most one manager session, and a claim held in code enforces it.

The manager is the permanent Pi session of a checkout. It holds the checkout's claim for the life of
its process, across reloads and new sessions in the same process. A new Pi that finds the claim held
does not run as a second manager. It exits and names the holder. The claim covers the bare root too,
so a repository has one batch manager. Workers are children of a manager and take no claim.

Starting work in a checkout is idempotent. Where a manager runs, a start delivers the message to it
and opens nothing. So every later step of a piece of work is a message to the session that already
holds its context, and the number of sessions no longer grows with the number of steps.

A claim whose holder is gone is taken over. Process IDs are reused, so a holder counts as live while
its terminal still runs Pi in that checkout. A holder that recorded no terminal is judged by its
process ID alone. A suspended Pi leaves the shell in its terminal's foreground, so a holder whose
process is stopped also counts as live, without a terminal check. A failed read of the terminal or
of the process state refuses a new session instead of taking the claim.

A holder in another hc session is judged by its pid alone. `fileLock` records the holder's
`HC_SESSION` as an optional owner field `hcSession`, written only when the variable is set, and
`LiveLockHolder` carries it. When the holder's `hcSession` differs from the starter's (unset equals
unset), the terminal fact is `none`, so a live pid refuses.

One terminal read never decides a takeover. A round reads the terminal, then the pid state. Any
round that shows a live holder refuses at once; a failed read refuses as before. Terminal
`not_found` in the same hc session is final, so one round decides it. No foreground, or another
foreground process, rereads after waits of 500, 1000, and 2000 ms, and takes over only when every
round shows the holder not live. The wait schedule and the round rule live in `claimDecision.ts`.
This covers Pi start-up and `fg` between the two reads.

## Consequences

### Positive

- While a manager runs, a start for its checkout cannot open a tab, so the sprawl stops at its
  source.
- One session per checkout keeps the whole context of its work, and the owner talks to that one
  session.
- The rule holds without any agent remembering it.

### Negative

- A person who starts Pi by hand in a checkout with a running manager gets the manager's terminal
  instead of a session.
- A long-lived manager fills its context, so compaction runs more often.
- A session that ran before the claim existed holds none until it restarts, so until then a start
  can open a manager beside it.
- A reused process ID that happens to belong to a stopped process, or to any live process when the
  holder recorded no terminal, keeps a dead claim held. A new session then refuses and names that
  holder until the process ends.

## Alternatives considered

### Fix only the rules and the start tool

Delete the new-tab rules and let `handover start` look for a running session. Rejected because a
prose rule did not hold before, and a lookup without a claim lets two concurrent starts both find no
session.

### Find the running session from `hc ls` instead of a claim

Match terminals by working folder and role at start time. Rejected because a terminal's folder and
labels are optional facts, and two starts at the same time both see no session.

### Rebuild orchestration from the ground up

Replace the roles, the inbox, and the worker model in one step. Rejected because the sprawl comes
from rules and from a start that can only create, and the inbox and the worker model stay usable
under the new rule.
