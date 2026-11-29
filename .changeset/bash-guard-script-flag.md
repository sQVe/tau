---
'tau': patch
---

Read a shell's `-s` flag as a script from standard input, so `bash -s foo` names no script file.
Treat an unreadable `env -S` value after a `command -v` lookup as running nothing, so a lookup is no
longer blocked, while a `setsid -f` fork before the lookup still detaches. Tell the caller of a
script-file block to run the script command directly, because a log file cannot clear that block.
