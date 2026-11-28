---
'tau': patch
---

Read a shell's `-s` flag as a script from standard input, so `bash -s foo` names no script file.
Treat a `command -v` lookup as running nothing, even when an `env -S` value after it cannot be read.
Tell the caller of a script-file block to run the script command directly, because a log file cannot
clear that block.
