---
'tau': patch
---

The bash guard and the commit guard now resolve a command's standard input through one resolver in
`src/shell/shellStreams.ts`, so both guards give the same answer for the same command. Two verdicts
change, and both follow bash:

- `bash -s <clean.txt 0<&7` fails in bash with `7: Bad file descriptor` and exit 1, so no code runs.
  The commit guard now reports an unreadable standard input and blocks the command, instead of
  reading `clean.txt` as code.
- `bash < evil.sh 0<&-` runs no code, because bash cannot open its standard input. The commit guard
  now allows the command instead of reading `evil.sh` as code.

Bash reports the second failure with exit 126 and
`error creating buffered stream: Bad file descriptor` in a normal shell, a pty, and a pipe, and with
exit 0 under the repository's test runner. The guard's verdict does not depend on that status. The
decision case pins that no code runs, accepts either status, and asserts the message when bash
reports 126.

A standard input bash opens for writing only, such as `sh 0>log`, carries no code, so the commit
guard no longer reads `log` as shell code. A read-write redirection, such as `sh 0<>log`, stays
code, because bash reads it.
