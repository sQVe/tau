---
'tau': patch
---

The bash guard and the commit guard now read every shell option letter through one parser in
`src/shell/shellOptions.ts`, so both guards give the same answer for the same option word.

One verdict loosens: `bash +c commit.sh` now allows the command. `bash +c commit.sh` exits 127 with
`bash: line 1: commit.sh: command not found`, and `zsh +c commit.sh` exits 127 with
`zsh:1: command not found: commit.sh`, so no file runs.

Four verdicts tighten:

- `bash +s script.sh` with a `git commit` heredoc now blocks. `bash +s file.sh` with standard input
  fed prints FROMSTDIN, while `zsh +s file.sh` prints FROMFILE, so standard input may be code.
- `bash +s script.sh < $FILE` now blocks, because the commit guard cannot read the expanded path.
- `bash -ocdablevars f.sh` now blocks. `zsh -ocdablevars f.sh` prints FROMFILE while
  `bash -ocdablevars f.sh` fails with `bash: f.sh: invalid option name`.
- `bash -onoclobber -c 'git status'` now blocks. `zsh -onoclobber -c 'echo Z'` prints Z while
  `bash -onoclobber -c 'echo B'` fails with `bash: -c: invalid option name`.

The inbox terminal-typing guard now refuses `bash -onoclobber -c 'hc send t1 x'` and
`bash -ocdablevars -c 'hc send t1 x'`. `zsh -onoclobber -c 'echo Z'` prints Z, so the code runs; the
guard now treats an unreadable option word as typing.

`+c` names inline code in both guards. `bash +c 'echo P1-bash'` and `zsh +c 'echo P1-zsh'` run the
code, so both guards read the next word as inline code instead of a script file.

`-oc posix code` names `code` as inline code. `bash -oc posix 'echo P2-bash'` prints `P2-bash`,
while `zsh -oc posix ...` fails with `zsh: no such option: c`, so only the bash reading remains.

`-co pipefail code` names `code` as inline code. `bash -co pipefail 'echo P4-bash'` and
`zsh -co pipefail 'echo P4-zsh'` run the code, so the commit guard no longer reports the code `o`
(ME-2252).

`+s` means standard input may be code, and the first operand may also be a script file.

A value letter with two or more letters after it, such as `-ocdablevars`, is unreadable.

The probes ran with bash 5.3.20 and zsh 5.9.2 under `/tmp/me2243-probe` and `/tmp/me2243-arch`.

ME-2252 folds in because its fix is the same letter walk. ME-2255 (attached `-c'cmd'`) stays out of
scope.
