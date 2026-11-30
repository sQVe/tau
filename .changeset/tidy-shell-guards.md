---
'tau': patch
---

The guards now read an option word that holds an expansion, the code word after `--` or a lone `-`,
and a brace expansion by its real alternatives. Probes use bash 5.3.20, `/usr/bin/sh` as bash
5.3.20, and zsh 5.9.2, with harmless scripts that print their name.

Verdicts that tighten, with their bash and zsh probes:

- The commit guard blocks `bash -O${EMPTY} extglob script.sh`. bash prints `FROM_script.sh`, while
  zsh prints `FROM_extglob`, so the shells run different scripts.
- Every guard blocks an unresolved option word, such as `bash -${X} extglob commit.sh`. bash prints
  `FROM_extglob` with `X` unset and `FROM_commit.sh` with `X=O`, while `zsh -O extglob commit.sh`
  prints `FROM_extglob`. The same rule covers `-o${EMPTY}`, `+$X`, and `--rcfile=$RC`. The cost is a
  false block on `bash -$FLAGS f.sh`: `bash --e harmless.sh` exits 2 with
  `bash: --e: invalid option`, and `bash --rcfile=/dev/null harmless.sh` exits 2 with
  `bash: --rcfile=/dev/null: invalid option`, while `zsh --rcfile=/dev/null harmless.sh` exits 1
  with `zsh: no such option: rcfile=/dev/null`.
- The commit guard now judges `extglob` in `sh {{-O,extglob},commit.sh}`. bash and zsh both print
  `<-O><extglob><commit.sh>` for `printf '<%s>' {{-O,extglob},commit.sh}`, and
  `zsh -O extglob commit.sh` prints `FROM_extglob`.
- The commit guard now judges `commit.sh` in `sh {{-o,extglob},commit.sh}`. bash and zsh both expand
  the word to `-o`, `extglob`, and `commit.sh`. `bash -o extglob commit.sh` and
  `sh -o extglob commit.sh` exit 2 with `invalid option name`, and `zsh -o extglob commit.sh` exits
  1 with `zsh: no such option: extglob`. The valid comparison `bash -o errexit commit.sh` runs
  `commit.sh` in bash, sh, and zsh, so `-o` consumes a value and `commit.sh` is a possible script.
- The commit guard blocks `sh {{-o},extglob}` when the file `{-o}` commits. bash and zsh both print
  `<{-o}><extglob>` for `printf '<%s>' {{-o},extglob}`, so `{-o}` is a possible file.
- The commit guard blocks `sh {commit.sh,x}` when `commit.sh` commits. bash and zsh both print
  `<commit.sh><x>` for `printf '<%s>' {commit.sh,x}`, so `commit.sh` is a possible file.
- The commit guard blocks `sh '{commit.sh,x}'` when `commit.sh` commits, although the quotes keep
  the word literal. bash and zsh both print `FROM_{commit.sh,x}` for a file named `{commit.sh,x}`,
  and `FROM_commit.sh` for the unquoted word. The parser drops the quotes before the guard reads the
  word, so the guard cannot tell the two apart.
- The bash guard gives an unreadable option word its own reason, separate from the `env -S` text.
  bash prints `FROM_extglob` for `bash -${X} extglob commit.sh` with `X` unset, and zsh prints
  `FROM_extglob` for `zsh -O extglob commit.sh`.

Verdicts that loosen, with their bash and zsh probes:

- The commit guard allows `bash -c -- '-O'` and `bash -c - '-O'`. bash exits 127 with
  `bash: line 1: -O: command not found`, and zsh exits 127 with `zsh:1: command not found: -O`, so
  the code text runs nothing.
- The commit guard allows `bash {{-c},"$CMD"}`. bash and zsh both print `<{-c}><commit.sh>` for
  `printf '<%s>' {{-c},commit.sh}`, so the word runs the literal file `{-c}`.
- The commit guard allows `sh {-o} harmless.sh`. bash and zsh both print `<{-o}>` for
  `printf '<%s>' {-o}`, so the word is the literal file `{-o}`.

A brace whose own level has no top-level comma is not split by that brace, but an inner brace or a
range still expands, and the guard keeps the raw word as the file candidate. That limit is older
than this change: `printf '<%s>' {{commit.sh,other.sh}}` prints `<{commit.sh}><{other.sh}>`, so the
file word is `{commit.sh}`, not `commit.sh`, and `printf '<%s>' {1..3}` prints `<1><2><3>`.
