---
'tau': patch
---

Build a file mode in one place: the shell mode step now carries only the names its caller uses, and
`fileMode` stays the only constructor of a file mode's codes and standard input flag.
