---
'tau': patch
---

The bash guard now reads a shell's script from the redirections that reach descriptor 0, including
those set by an `exec` or an enclosing group, and from a heredoc that a descriptor copy feeds to
descriptor 0. `exec 0<script.sh; bash &` is blocked as an unreadable script file,
`bash 1>/dev/null 0<&1 &` is allowed because its stdin duplicates the null device, and
`bash 3<<'EOF' 0<&3 &` reads its heredoc body instead of reporting an unreadable stdin.

A file opened for reading now records its access, because every write to it fails. Stderr redirected
from a read-opened file counts as a hidden failure: `cmd 2>/dev/null 2<log &` and `cmd 2<log &` are
blocked. A file opened read-write stays a writable log, so `cmd 2<>log &` is allowed.
