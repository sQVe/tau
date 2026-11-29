---
'tau': patch
---

The bash guard, the commit guard, and the inbox guard now treat a shell option word with a capital
`O` as unreadable, so they block it instead of judging a script the shell may not run. bash takes
the next word as the value of `-O` and then runs the word after it, while zsh gives `-O` no value
and runs the next word. The shells run different scripts and both run code, so no single reading is
safe.

Verdicts that tighten, probed with bash 5.3.20 and zsh 5.9.2:

- `bash -O <shopt> -c ...` now blocks. `bash -O nocasematch -c 'echo CODE'` prints `CODE`, while
  `zsh -O nocasematch -c 'echo CODE'` fails with `zsh: can't open input file: nocasematch`, so the
  two shells run different code.
- `zsh -O x.sh y.sh` now blocks. It prints the output of `x.sh`, while `bash -O x.sh y.sh` exits 2
  with `bash: x.sh: invalid shell option name`. Both guards used to judge the harmless `y.sh`.
- `bash -O extglob f.sh` now blocks as unreadable. bash runs `f.sh` (prints `FROM_F`), while
  `zsh -O extglob f.sh` exits 127 with `zsh: can't open input file: extglob`.
- `bash -Os f.sh` now blocks. `zsh -Os f.sh` reads standard input (prints `FROM_STDIN`), while
  `bash -Os f.sh` exits 2 with `bash: f.sh: invalid shell option name`.
- `bash -Oc extglob 'cmd 2>/dev/null' &` now blocks as unreadable. bash runs the code
  `cmd 2>/dev/null` and discards its stderr, while zsh runs `extglob`.
- `bash -c -- '-O'` now blocks in the commit guard. The word is code text, so this is a false block
  that the same rule causes; bash runs the code `-O`, which is nothing.

`-Oo` and `-oO` stay unreadable, and a capital `O` inside attached code, as in `-c'echo O'`, keeps
its attached-code reading. Lowercase `-o` words keep today's answers.
