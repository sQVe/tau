# tau

## 1.6.20

### Patch Changes

- [#932](https://github.com/sQVe/tau/pull/932)
  [`4ad8468`](https://github.com/sQVe/tau/commit/4ad84683a293ab7be226349817528b30d8d990a7) Thanks
  [@sQVe](https://github.com/sQVe)! - The `slice` `read` path, and the `ticket` and `start_slice`
  tools, now report a body update when a draft file and the Linear description differ only inside an
  indented code block.

## 1.6.19

### Patch Changes

- [#922](https://github.com/sQVe/tau/pull/922)
  [`5674607`](https://github.com/sQVe/tau/commit/5674607db59146326ad772c62afd8b9ede04ed0e) Thanks
  [@sQVe](https://github.com/sQVe)! - `architect` `open` on a running architect now returns
  `{ status: 'running', terminal, delivered: false, next }` instead of
  `{ status: 'running', terminal }`. `next` tells the lead to send the request with `handover`
  `send` after `hc wait` shows the architect ended its turn. `open` still sends nothing itself.

- [#929](https://github.com/sQVe/tau/pull/929)
  [`b10f8e1`](https://github.com/sQVe/tau/commit/b10f8e16cf00a68cfdddfe48ea90aa496f28e7a9) Thanks
  [@sQVe](https://github.com/sQVe)! - The `slice` `read` path, and the `ticket` and `start_slice`
  tools, no longer report a body update for a draft file whose text differs from the Linear
  description only by the newlines at its end. Linear stores a description without them, so a plan
  now reports no write when the text matches.

- [#928](https://github.com/sQVe/tau/pull/928)
  [`5367975`](https://github.com/sQVe/tau/commit/53679753ecd33eac2c6746d10fe70e75df195bbb) Thanks
  [@sQVe](https://github.com/sQVe)! - The guards now read an option word that holds an expansion,
  the code word after `--` or a lone `-`, and a brace expansion by its real alternatives. Probes use
  bash 5.3.20, `/usr/bin/sh` as bash 5.3.20, and zsh 5.9.2, with harmless scripts that print their
  name.

  Verdicts that tighten, with their bash and zsh probes:

  - The commit guard blocks `bash -O${EMPTY} extglob script.sh`. bash prints `FROM_script.sh`, while
    zsh prints `FROM_extglob`, so the shells run different scripts.
  - Every guard blocks an unresolved option word, such as `bash -${X} extglob commit.sh`. bash
    prints `FROM_extglob` with `X` unset and `FROM_commit.sh` with `X=O`, while
    `zsh -O extglob commit.sh` prints `FROM_extglob`. The same rule covers `-o${EMPTY}`, `+$X`, and
    `--rcfile=$RC`. The cost is a false block on `bash -$FLAGS f.sh`: `bash --e harmless.sh` exits 2
    with `bash: --e: invalid option`, and `bash --rcfile=/dev/null harmless.sh` exits 2 with
    `bash: --rcfile=/dev/null: invalid option`, while `zsh --rcfile=/dev/null harmless.sh` exits 1
    with `zsh: no such option: rcfile=/dev/null`.
  - The commit guard now judges `extglob` in `sh {{-O,extglob},commit.sh}`. bash and zsh both print
    `<-O><extglob><commit.sh>` for `printf '<%s>' {{-O,extglob},commit.sh}`, and
    `zsh -O extglob commit.sh` prints `FROM_extglob`.
  - The commit guard now judges `commit.sh` in `sh {{-o,extglob},commit.sh}`. bash and zsh both
    expand the word to `-o`, `extglob`, and `commit.sh`. `bash -o extglob commit.sh` and
    `sh -o extglob commit.sh` exit 2 with `invalid option name`, and `zsh -o extglob commit.sh`
    exits 1 with `zsh: no such option: extglob`. The valid comparison `bash -o errexit commit.sh`
    runs `commit.sh` in bash, sh, and zsh, so `-o` consumes a value and `commit.sh` is a possible
    script.
  - The commit guard blocks `sh {{-o},extglob}` when the file `{-o}` commits. bash and zsh both
    print `<{-o}><extglob>` for `printf '<%s>' {{-o},extglob}`, so `{-o}` is a possible file.
  - The commit guard blocks `sh {commit.sh,x}` when `commit.sh` commits. bash and zsh both print
    `<commit.sh><x>` for `printf '<%s>' {commit.sh,x}`, so `commit.sh` is a possible file.
  - The commit guard blocks `sh '{commit.sh,x}'` when `commit.sh` commits, although the quotes keep
    the word literal. bash and zsh both print `FROM_{commit.sh,x}` for a file named `{commit.sh,x}`,
    and `FROM_commit.sh` for the unquoted word. The parser drops the quotes before the guard reads
    the word, so the guard cannot tell the two apart.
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
  than this change: `printf '<%s>' {{commit.sh,other.sh}}` prints `<{commit.sh}><{other.sh}>`, so
  the file word is `{commit.sh}`, not `commit.sh`, and `printf '<%s>' {1..3}` prints `<1><2><3>`.

## 1.6.18

### Patch Changes

- [#919](https://github.com/sQVe/tau/pull/919)
  [`3113e3c`](https://github.com/sQVe/tau/commit/3113e3c74610c9f8831c910adc95f0c393055991) Thanks
  [@sQVe](https://github.com/sQVe)! - Tell the lead to check for workers in its own checkout before
  a batch, and to read the diff of a dead session's commits before taking them.

- [#920](https://github.com/sQVe/tau/pull/920)
  [`eb8d6d4`](https://github.com/sQVe/tau/commit/eb8d6d4d4db4df3e8482a9fc0861797b0d126c4f) Thanks
  [@sQVe](https://github.com/sQVe)! - The bash guard, the commit guard, and the inbox guard now
  treat a shell option word with a capital `O` as unreadable, so they block it instead of judging a
  script the shell may not run. bash takes the next word as the value of `-O` and then runs the word
  after it, while zsh gives `-O` no value and runs the next word. The shells run different scripts
  and both run code, so no single reading is safe.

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
  - `bash -c -- '-O'` now blocks in the commit guard. The word is code text, so this is a false
    block that the same rule causes; bash runs the code `-O`, which is nothing.

  `-Oo` and `-oO` stay unreadable, and a capital `O` inside attached code, as in `-c'echo O'`, keeps
  its attached-code reading. Lowercase `-o` words keep today's answers.

## 1.6.17

### Patch Changes

- [#916](https://github.com/sQVe/tau/pull/916)
  [`8a1fead`](https://github.com/sQVe/tau/commit/8a1fead249647fbe1d9e34578e4b5d9d8bbc5a5f) Thanks
  [@sQVe](https://github.com/sQVe)! - The bash guard and the commit guard now read every shell
  option letter through one parser in `src/shell/shellOptions.ts`, so both guards give the same
  answer for the same option word.

  One verdict loosens: `bash +c commit.sh` now allows the command. `bash +c commit.sh` exits 127
  with `bash: line 1: commit.sh: command not found`, and `zsh +c commit.sh` exits 127 with
  `zsh:1: command not found: commit.sh`, so no file runs.

  Four verdicts tighten:

  - `bash +s script.sh` with a `git commit` heredoc now blocks. `bash +s file.sh` with standard
    input fed prints FROMSTDIN, while `zsh +s file.sh` prints FROMFILE, so standard input may be
    code.
  - `bash +s script.sh < $FILE` now blocks, because the commit guard cannot read the expanded path.
  - `bash -ocdablevars f.sh` now blocks. `zsh -ocdablevars f.sh` prints FROMFILE while
    `bash -ocdablevars f.sh` fails with `bash: f.sh: invalid option name`.
  - `bash -onoclobber -c 'git status'` now blocks. `zsh -onoclobber -c 'echo Z'` prints Z while
    `bash -onoclobber -c 'echo B'` fails with `bash: -c: invalid option name`.

  The inbox terminal-typing guard now refuses `bash -onoclobber -c 'hc send t1 x'` and
  `bash -ocdablevars -c 'hc send t1 x'`. `zsh -onoclobber -c 'echo Z'` prints Z, so the code runs;
  the guard now treats an unreadable option word as typing.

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

  ME-2252 folds in because its fix is the same letter walk. ME-2255 (attached `-c'cmd'`) stays out
  of scope.

## 1.6.16

### Patch Changes

- [#912](https://github.com/sQVe/tau/pull/912)
  [`2789e35`](https://github.com/sQVe/tau/commit/2789e35f05799b9ee73921f809f57ebbf6e353ca) Thanks
  [@sQVe](https://github.com/sQVe)! - The bash guard and the commit guard now read a shell's option
  letters through one parser in `src/shell/shellOptions.ts`, so both guards give the same answer for
  the same option word. The parser covers `-s`, `+s`, `-c`, `+c`, `-oc`, `--stdin`, `--rcfile` and
  `--init-file`.

  One verdict changes: `--stdin` now means standard input for `shellScriptOf`. Bash and sh reject
  the word with `--stdin: invalid option` and exit 2, and zsh reads its code from standard input, so
  the readers judge standard input instead of the file operand.
  `shellScriptOf(['bash', '--stdin', 'x.sh'])` reports `none` instead of the file `x.sh`. The four
  readers are the bash guard, the commit guard through `shellMode`, the inbox guard in
  `src/extensions/inbox/guardDecision.ts`, and the started model readback in
  `src/piStart/startedModel/startedModelReadback.ts`.

  - The bash guard reads `bash --stdin script.sh` as a shell that reads the terminal, so it allows
    the command instead of blocking an uninspectable script file. A detached
    `bash --stdin script.sh >/dev/null 2>&1 &` reports a hidden failure instead of a script file.
  - The started model readback reports a terminal whose foreground is `bash --stdin script.sh` as a
    non-Pi foreground instead of waiting for Pi until the caller's deadline.
  - The commit guard and the inbox keep their current verdicts; their cases pin the shared answer.

  `+c`, `-oc` and `+s` keep their current answers, which bash disagrees with. A later change moves
  those rules in the same parser.

- [#909](https://github.com/sQVe/tau/pull/909)
  [`6095096`](https://github.com/sQVe/tau/commit/6095096fe91542d4bb7323b1fc60b5d63716f195) Thanks
  [@sQVe](https://github.com/sQVe)! - The bash guard and the commit guard now resolve a command's
  standard input through one resolver in `src/shell/shellStreams.ts`, so both guards give the same
  answer for the same command. Two verdicts change, and both follow bash:

  - `bash -s <clean.txt 0<&7` fails in bash with `7: Bad file descriptor` and exit 1, so no code
    runs. The commit guard now reports an unreadable standard input and blocks the command, instead
    of reading `clean.txt` as code.
  - `bash < evil.sh 0<&-` runs no code, because bash cannot open its standard input. The commit
    guard now allows the command instead of reading `evil.sh` as code.

  Bash reports the second failure with exit 126 and
  `error creating buffered stream: Bad file descriptor` in a normal shell, a pty, and a pipe, and
  with exit 0 under the repository's test runner. The guard's verdict does not depend on that
  status. The decision case pins that no code runs, accepts either status, and asserts the message
  when bash reports 126.

  A standard input bash opens for writing only, such as `sh 0>log`, carries no code, so the commit
  guard no longer reads `log` as shell code. A read-write redirection, such as `sh 0<>log`, stays
  code, because bash reads it.

## 1.6.15

### Patch Changes

- [#904](https://github.com/sQVe/tau/pull/904)
  [`c856ce2`](https://github.com/sQVe/tau/commit/c856ce2758d1068ddb8140d87e24884da19624f7) Thanks
  [@sQVe](https://github.com/sQVe)! - The bash guard now reads a shell's script from the
  redirections that reach descriptor 0, including those set by an `exec` or an enclosing group, and
  from a heredoc that a descriptor copy feeds to descriptor 0. `exec 0<script.sh; bash &` is blocked
  as an unreadable script file, `bash 1>/dev/null 0<&1 &` is allowed because its stdin duplicates
  the null device, and `bash 3<<'EOF' 0<&3 &` reads its heredoc body instead of reporting an
  unreadable stdin.

  A file opened for reading now records its access, because every write to it fails. Stderr
  redirected from a read-opened file counts as a hidden failure: `cmd 2>/dev/null 2<log &` and
  `cmd 2<log &` are blocked. A file opened read-write stays a writable log, so `cmd 2<>log &` is
  allowed.

- [#907](https://github.com/sQVe/tau/pull/907)
  [`41b8628`](https://github.com/sQVe/tau/commit/41b86285dbfd1209bc82cefbc27d76e5643440a7) Thanks
  [@sQVe](https://github.com/sQVe)! - The bash guard now reads a backgrounded shell's script from a
  heredoc it inherits, from a group redirection such as `{ bash; } <<EOF &` or from an earlier
  `exec 0<<EOF`. It blocks those shapes when the heredoc body hides a failure, and still allows them
  when the body is `true`.

- [#901](https://github.com/sQVe/tau/pull/901)
  [`a12333e`](https://github.com/sQVe/tau/commit/a12333e22ff2fe7cced027d51576d48cdcf8b559) Thanks
  [@sQVe](https://github.com/sQVe)! - Keep the shell guard files under their size signals. The bash
  guard decision test file now holds one file per behaviour, with its shared helpers in
  `tests/bashGuardCommands.ts`, and the wrapper option tables live in
  `src/wrapperAnalysis/wrapperTables.ts`. No behaviour changes.

## 1.6.14

### Patch Changes

- [#900](https://github.com/sQVe/tau/pull/900)
  [`d060851`](https://github.com/sQVe/tau/commit/d0608518831a0413747e107081cd8a70ea9ffb54) Thanks
  [@sQVe](https://github.com/sQVe)! - Block a `setsid` fork spelled as a long-option prefix, such as
  `setsid --fo cmd 2>/dev/null`. getopt_long reads any unique prefix of `--fork` as the fork option,
  so the bash guard now treats those spellings as detached output too.

- [#897](https://github.com/sQVe/tau/pull/897)
  [`ccd7da9`](https://github.com/sQVe/tau/commit/ccd7da94df016d0c446f6d19ba84530ec35bc107) Thanks
  [@sQVe](https://github.com/sQVe)! - Allow a `setsid -f` call that also waits for its child, such
  as `setsid -f -w cmd 2>/dev/null`. setsid then returns the child's exit status, so the bash guard
  no longer blocks it as detached output. A `setsid -f` call without a wait flag, or one run with
  `&`, is still blocked.

## 1.6.13

### Patch Changes

- [#894](https://github.com/sQVe/tau/pull/894)
  [`0ea1f6d`](https://github.com/sQVe/tau/commit/0ea1f6d9677c0b391ce5c6316766ca549c69b309) Thanks
  [@sQVe](https://github.com/sQVe)! - Report a worker package snapshot that an abandoned install
  keeps. When a launch stops while a package install still runs, the cleanup reports the snapshot it
  kept, once per Pi session. The report requests a worker scan, so the notice does not wait for the
  next launch or a worker event. If the manager ends before the notice shows, the liveness sweep
  tries the removal again after its 24-hour unused window, and reports it if that removal also
  fails.

- [#892](https://github.com/sQVe/tau/pull/892)
  [`b761949`](https://github.com/sQVe/tau/commit/b761949f0a60c2239976cc6f589c24d2500c7a69) Thanks
  [@sQVe](https://github.com/sQVe)! - Give the remaining nine real-Git commit tests a 30 s budget,
  track bare test repositories for exit cleanup, and report temporary directory removal failures at
  process exit.

- [#896](https://github.com/sQVe/tau/pull/896)
  [`c7835ff`](https://github.com/sQVe/tau/commit/c7835ffb4a4d8d2f51e2d0dd8ac54bb1b3072d4f) Thanks
  [@sQVe](https://github.com/sQVe)! - Add a regression test that pins that a full check runs a tool
  its command starts in a child process from the checkout's mise pin. No behavior changes.

## 1.6.12

### Patch Changes

- [#889](https://github.com/sQVe/tau/pull/889)
  [`e90514a`](https://github.com/sQVe/tau/commit/e90514a5f320bfea363caf40403e4ffe37dc8fd5) Thanks
  [@sQVe](https://github.com/sQVe)! - Give five commit tests that run real Git a 30 s budget and
  retry their temporary repository cleanup.

- [#890](https://github.com/sQVe/tau/pull/890)
  [`5600461`](https://github.com/sQVe/tau/commit/5600461a30ef5fc7a57dd178c871ede9fd0fda72) Thanks
  [@sQVe](https://github.com/sQVe)! - Refuse to remove a worker temporary folder that is a mount
  point, or holds one, before deleting anything. The gate reads `/proc/self/mountinfo`, so on a
  system without that file, such as macOS, it sees no mounts and the folder is not protected.

## 1.6.11

### Patch Changes

- [#885](https://github.com/sQVe/tau/pull/885)
  [`d8a2e86`](https://github.com/sQVe/tau/commit/d8a2e8669e55dff617a4ae8a34ac4aa8a0f7b893) Thanks
  [@sQVe](https://github.com/sQVe)! - Remove the unread `reply` field from the architect open launch
  result, and share one helper for the launch error and one for the launch model in its tests. No
  behavior changes.

- [#884](https://github.com/sQVe/tau/pull/884)
  [`cdde764`](https://github.com/sQVe/tau/commit/cdde764838bdf6c64f92b7417ae1e5d349254709) Thanks
  [@sQVe](https://github.com/sQVe)! - Record a `<<-` heredoc body without the leading tabs bash
  removes from every line. A plain `<<` heredoc body keeps its tabs.

- [#887](https://github.com/sQVe/tau/pull/887)
  [`f99e98f`](https://github.com/sQVe/tau/commit/f99e98fb9351beb172b9ef9526d46cfa9aa6bdf1) Thanks
  [@sQVe](https://github.com/sQVe)! - Name the kept folder and the link target in the worker folder
  sweep notice for a symlinked temporary root.

- [#888](https://github.com/sQVe/tau/pull/888)
  [`092270f`](https://github.com/sQVe/tau/commit/092270f9c2314bf26547e636eb943e991653df7e) Thanks
  [@sQVe](https://github.com/sQVe)! - Build a file mode in one place: the shell mode step now
  carries only the names its caller uses, and `fileMode` stays the only constructor of a file mode's
  codes and standard input flag.

## 1.6.10

### Patch Changes

- [#881](https://github.com/sQVe/tau/pull/881)
  [`37a05f8`](https://github.com/sQVe/tau/commit/37a05f8e3f3848c2398fe47f35269bc95a50f88b) Thanks
  [@sQVe](https://github.com/sQVe)! - Run the full check and mutation check through the checkout's
  mise config when it has one and mise is on `PATH`. The configured command stays the check
  identity, so saved passing records still match.

## 1.6.9

### Patch Changes

- [#878](https://github.com/sQVe/tau/pull/878)
  [`4574f58`](https://github.com/sQVe/tau/commit/4574f58104d131c93ca18589396bb1535728987f) Thanks
  [@sQVe](https://github.com/sQVe)! - Route the architect open's launch failure through the shared
  helper that owns the recognized-cancellation rule. The comment above the readback branch now
  states that rule.

- [#876](https://github.com/sQVe/tau/pull/876)
  [`c428090`](https://github.com/sQVe/tau/commit/c428090f955b8deabfd4a8731af2902280ff1cb2) Thanks
  [@sQVe](https://github.com/sQVe)! - Keep the detached-output guard blocking a shell that reads its
  script from a duplicated stdin descriptor, such as `bash 0<&3`, and cover that case with a test.

## 1.6.8

### Patch Changes

- [#870](https://github.com/sQVe/tau/pull/870)
  [`b2b16e6`](https://github.com/sQVe/tau/commit/b2b16e6c6a447267ed83558968d3f9fc2ca83af0) Thanks
  [@sQVe](https://github.com/sQVe)! - Read a shell's `-s` flag as a script from standard input, so
  `bash -s foo` names no script file. Treat an unreadable `env -S` value after a `command -v` lookup
  as running nothing, so a lookup is no longer blocked, while a `setsid -f` fork before the lookup
  still detaches. Tell the caller of a script-file block to run the script command directly, because
  a log file cannot clear that block.

- [#875](https://github.com/sQVe/tau/pull/875)
  [`4f44ec3`](https://github.com/sQVe/tau/commit/4f44ec3ae44abf9b8e9c9ec3b2ae841fc99fde54) Thanks
  [@sQVe](https://github.com/sQVe)! - Share the env program-word predicate between the commit
  guard's two env scans, and pass the started terminal, deadline, and abort signal to the
  started-tab readback through its request.

- [#872](https://github.com/sQVe/tau/pull/872)
  [`502ca9a`](https://github.com/sQVe/tau/commit/502ca9abc87f58325e9ff7282b8953733b7dfc73) Thanks
  [@sQVe](https://github.com/sQVe)! - Give tests that start real processes a budget above the
  in-process default.

- [#874](https://github.com/sQVe/tau/pull/874)
  [`ffde41e`](https://github.com/sQVe/tau/commit/ffde41ede090345a962a657221d4034076d3e1bf) Thanks
  [@sQVe](https://github.com/sQVe)! - The started-model readback now reads the attempt's foreground
  value once. Its deadline and failure-streak behaviour is unchanged.

## 1.6.7

### Patch Changes

- [#868](https://github.com/sQVe/tau/pull/868)
  [`d0e5cc1`](https://github.com/sQVe/tau/commit/d0e5cc11afc8d323b45e932f57af1c8ab2c29ad4) Thanks
  [@sQVe](https://github.com/sQVe)! - Let assignment paths take an agent directory.

## 1.6.6

### Patch Changes

- [#864](https://github.com/sQVe/tau/pull/864)
  [`ffdc120`](https://github.com/sQVe/tau/commit/ffdc120614a7f5e644670156dfcaa072e540d1d8) Thanks
  [@sQVe](https://github.com/sQVe)! - Make `PiLaunchResult` a union of completed,
  started-unverified, and failed launches, so a caller cannot read a field the outcome does not
  carry. The launch behaviour does not change.

- [#867](https://github.com/sQVe/tau/pull/867)
  [`c39e13f`](https://github.com/sQVe/tau/commit/c39e13ffbb54c9e5308828bbd7a25e057cdf299a) Thanks
  [@sQVe](https://github.com/sQVe)! - Move the strict tool registration wrapper into
  `src/schema/strictToolRegistration.ts` and the shared schema helpers into `src/schema/schema.ts`.
  Import paths change, and the tool registration behaviour does not.

- [#863](https://github.com/sQVe/tau/pull/863)
  [`b3c4092`](https://github.com/sQVe/tau/commit/b3c4092df6e76683df67ea93ea76a138930caecc) Thanks
  [@sQVe](https://github.com/sQVe)! - Remove a worker scratch folder or package snapshot that holds
  read-only files or directories. When the first removal is denied, the sweep makes the owned
  directories writable and retries the removal. The repair does not change file modes. A folder that
  holds a mount point is refused, and a folder it still cannot remove is reported once per Pi
  session with the folder path and the next safe step.

## 1.6.5

### Patch Changes

- [#861](https://github.com/sQVe/tau/pull/861)
  [`cac2606`](https://github.com/sQVe/tau/commit/cac260658f6efb1850c653e0c42bf71198c32fbd) Thanks
  [@sQVe](https://github.com/sQVe)! - Move the `env -S` split-string parser out of the wrapper
  analysis entry into its own module. The parser's behaviour does not change.

## 1.6.4

### Patch Changes

- [#858](https://github.com/sQVe/tau/pull/858)
  [`11c0b68`](https://github.com/sQVe/tau/commit/11c0b681ca72af874520273854ba25fdc3f990a1) Thanks
  [@sQVe](https://github.com/sQVe)! - Split the shell parser's redirection rules, heredoc reader,
  and shell-identifier state into their own modules. The parser's behaviour does not change.

- [#859](https://github.com/sQVe/tau/pull/859)
  [`d3ab5db`](https://github.com/sQVe/tau/commit/d3ab5db98dea1682eb456518db743f78df972239) Thanks
  [@sQVe](https://github.com/sQVe)! - Clear the strict registration probe's `reached` flag inside
  `probeOutcome` before each readback, so a reused probe reports only the wrapper it reached in that
  read. `stillInstalled` no longer resets the flag itself.

## 1.6.3

### Patch Changes

- [#853](https://github.com/sQVe/tau/pull/853)
  [`2d7ba23`](https://github.com/sQVe/tau/commit/2d7ba23286c73ac151733df1e341cc74ffb7a06e) Thanks
  [@sQVe](https://github.com/sQVe)! - Block a Git commit that a variable expansion hides from the
  commit guard. In code a shell is known to run, such as `sh -c`, `eval`, a here-string, a heredoc
  on a shell's input, or an `env -S` value, the guard now blocks a variable in the command name, in
  a Git word before the subcommand, or in the shell's mode word. A variable in any other word stays
  data, including a trailing `source` operand and text that is only a candidate script. A value
  attached to a Git option counts as data only when it has no variable: the parser drops quotes, so
  a quoted value is blocked too, because the guard cannot tell it from the unquoted form that can
  split into the subcommand. The guard still does not read a script file whose name is a variable.

- [#854](https://github.com/sQVe/tau/pull/854)
  [`90e563f`](https://github.com/sQVe/tau/commit/90e563fbc111f37851597088b89895939d4f8e07) Thanks
  [@sQVe](https://github.com/sQVe)! - Bound Tau's subprocess waits. Each `ps` probe times out after
  2000 ms, and a synchronous `ps` launch failure counts as a failed read. A process group that still
  runs 2000 ms after SIGKILL is reported as unconfirmed; `execInGroup` still waits for the group to
  close, including after a child error, and adds the did-not-stop line to stderr. `execInGroup`
  keeps at most 1,048,576 characters of stdout and of stderr separately, so a stdout flood cannot
  drop a later stderr diagnostic. `hc connect` keeps at most 1,048,576 characters of stdout and the
  first 4096 characters of stderr. `hc connect` reports a stdout overflow even when the command
  exits nonzero or an earlier write failed, but a recorded abort survives a later overflow, detaches
  its handlers, and destroys its pipes when it settles. It does not signal a child that already
  exited and arms no kill or confirm timer then, so it settles on close with a reason that does not
  claim SIGKILL. Its confirm window runs 2000 ms from the moment SIGKILL is sent. A stream failure
  recorded before an abort stays the failure of record. `runGit` arms each escalation timer before
  signaling, sends SIGTERM at its deadline, SIGKILL 5000 ms later, and settles 2000 ms after
  SIGKILL, destroying its output pipes then; it arms that final fallback only after the SIGKILL
  step. A refused SIGKILL reports that Git could not be stopped instead of claiming the signal was
  sent. A Git that exits before the deadline or during the grace keeps its output, a timeout of 0
  means no timeout, and a negative timeout is rejected with a local message. An abort or
  buffer-limit error keeps its own reason, and a late abort without a native abort error still
  reports the timeout.

## 1.6.2

### Patch Changes

- [#848](https://github.com/sQVe/tau/pull/848)
  [`e28cec9`](https://github.com/sQVe/tau/commit/e28cec92a24d11961e1eeb8af9e8d7515f2dc97e) Thanks
  [@sQVe](https://github.com/sQVe)! - A TDD focused run no longer reports pass when its selected
  test was skipped or todo while another test passed. A report that counts no failure but holds a
  failed assertion now reports fail. A configured `verificationArgv` is rejected when it carries a
  positional argument, a bare `--`, or a test name filter, including a negated one, because those
  compete with the files and names Tau selects. Only `run` is accepted directly after `vitest`, and
  a `related` command word is refused because Tau writes the `related` command itself for the
  affected scope.

## 1.6.1

### Patch Changes

- [#850](https://github.com/sQVe/tau/pull/850)
  [`71a3bb3`](https://github.com/sQVe/tau/commit/71a3bb381d51c997445b87df25554dbae6b46d84) Thanks
  [@sQVe](https://github.com/sQVe)! - Refuse `architect open` while another live Pi holds the
  recorded session. `open` reads the session lock before it launches a resume, names the holding
  terminal and pid, and starts no pane. End that Pi once it is idle, then call `architect open`
  again. A failed session-lock read warns and resumes instead of refusing.

- [#847](https://github.com/sQVe/tau/pull/847)
  [`2a7e4a2`](https://github.com/sQVe/tau/commit/2a7e4a2038d2c6a3a7409ab90d349d0c7624f361) Thanks
  [@sQVe](https://github.com/sQVe)! - Redact structured content when a tool result is withheld,
  refuse a second item result instead of replacing it, and keep a run open when its stop command
  fails.

## 1.6.0

### Minor Changes

- [#816](https://github.com/sQVe/tau/pull/816)
  [`997c637`](https://github.com/sQVe/tau/commit/997c637d34ccfcab5a2ec798164b9bda7abaf022) Thanks
  [@sQVe](https://github.com/sQVe)! - Refuse a launch whose started Pi process was given another
  model than the request. `handover` `start` and `architect` `open` read the started process's
  arguments and report the `model` those arguments name as `provider/model-id`, and `handover`
  `start` reports `default` when they name none. A model that differs from the request, or arguments
  that cannot be read, refuses the launch and names the live terminal so the caller can stop it.
  Every registered tool now rejects an undeclared argument, and `bash` blocks a detached command
  that sends its stderr to `/dev/null` or into a pipeline that discards it.

## 1.5.0

### Minor Changes

- [#825](https://github.com/sQVe/tau/pull/825)
  [`b0a3811`](https://github.com/sQVe/tau/commit/b0a3811f3758291dcd7daebef0d9ef005bea2660) Thanks
  [@sQVe](https://github.com/sQVe)! - The `pr` tool now dry-runs and publishes PR titles, bodies,
  comments, and reviews from files. It returns prose findings before publishing and refuses a file
  that changed after the dry run.

## 1.4.2

### Patch Changes

- [#827](https://github.com/sQVe/tau/pull/827)
  [`8cb8911`](https://github.com/sQVe/tau/commit/8cb89111e11015023c6e5b1632dbea20bbcd017d) Thanks
  [@sQVe](https://github.com/sQVe)! - The commit guard now reads a script file a bash command names,
  such as `sh commit.sh`, so a commit inside it is blocked like an inline one.

## 1.4.1

### Patch Changes

- [#774](https://github.com/sQVe/tau/pull/774)
  [`08579d5`](https://github.com/sQVe/tau/commit/08579d5d1ff09de0ba36bbaa90f607e2271162d6) Thanks
  [@renovate](https://github.com/apps/renovate)! - Accept U+FFFD when an out-of-range numeric
  character reference appears in prose text, matching how marked 18.2.1 decodes it.

- [#763](https://github.com/sQVe/tau/pull/763)
  [`16f5951`](https://github.com/sQVe/tau/commit/16f59514af1e88723bd8c700f95e9b8648e40bc5) Thanks
  [@renovate](https://github.com/apps/renovate)! - Type the readFile test fakes from the Node.js
  readFile parameters, so they type-check with `@types/node` 24.19.

## 1.4.0

### Minor Changes

- [#814](https://github.com/sQVe/tau/pull/814)
  [`c6834e4`](https://github.com/sQVe/tau/commit/c6834e47b8695c3b5eaa16348c96c8ae98217da8) Thanks
  [@sQVe](https://github.com/sQVe)! - Refuse a `qa` success report on a web app unless it carries a
  `page-inventory.md` that lists each page and every element it saw.

### Patch Changes

- [#831](https://github.com/sQVe/tau/pull/831)
  [`74cd865`](https://github.com/sQVe/tau/commit/74cd865249349dbc54eb701aa43cdde412610c4d) Thanks
  [@sQVe](https://github.com/sQVe)! - Accept the anchors GitHub generates for a guide heading that
  holds a character such as `½`, and for an `a` element with a `name` or `id` attribute, so a synced
  guide with such a link is no longer reported as a broken installation.

- [#834](https://github.com/sQVe/tau/pull/834)
  [`812c297`](https://github.com/sQVe/tau/commit/812c29718bdd1f9b9ec7b62367a8d1a982ee3e64) Thanks
  [@sQVe](https://github.com/sQVe)! - Let the `ticket` `cancel` action cancel a ticket whose merged
  pull request only mentions it. Only a pull request that closes the ticket still refuses.

- [#797](https://github.com/sQVe/tau/pull/797)
  [`a1cfc12`](https://github.com/sQVe/tau/commit/a1cfc12e37eb829e2ef1472f34fe3982c8afa1f2) Thanks
  [@sQVe](https://github.com/sQVe)! - Accept a `handover-answer` in the asker's session only for an
  open question it asked of that lead. An accepted answer marks the record answered and starts the
  asker's next turn with the answer text. A repeat of the saved answer starts no second turn.

- [#797](https://github.com/sQVe/tau/pull/797)
  [`a1cfc12`](https://github.com/sQVe/tau/commit/a1cfc12e37eb829e2ef1472f34fe3982c8afa1f2) Thanks
  [@sQVe](https://github.com/sQVe)! - Give every lead session a `handover_answer` tool. It answers a
  handover question this session received, by its question ID, and sends one answer to the asker. It
  reports `queued`, `refused` with a reason, or `unknown` where a retry with the same answer is
  safe. It refuses a question this session never received before it sends anything.

- [#826](https://github.com/sQVe/tau/pull/826)
  [`f2b50ef`](https://github.com/sQVe/tau/commit/f2b50eff70746d92248c8e348bbc29ab191744a5) Thanks
  [@sQVe](https://github.com/sQVe)! - The nextest integration test assertions now carry the build
  diagnostic in their failure message.

- [#797](https://github.com/sQVe/tau/pull/797)
  [`a1cfc12`](https://github.com/sQVe/tau/commit/a1cfc12e37eb829e2ef1472f34fe3982c8afa1f2) Thanks
  [@sQVe](https://github.com/sQVe)! - Tell the lead how to answer a handover question: ask the user
  for an approval-only action, ask the architect for a design question, and answer the rest
  directly. Tell a receiving session to ask its sender with `handover_question` before its user.

- [#833](https://github.com/sQVe/tau/pull/833)
  [`404a9db`](https://github.com/sQVe/tau/commit/404a9db4a2188ef4feae863a39cef3cad3626c9e) Thanks
  [@sQVe](https://github.com/sQVe)! - Refuse a worker report whose section heading appears only
  inside a fenced code block, such as a `## Decisions` line in an example, so a report cannot omit
  the real section.

- [#830](https://github.com/sQVe/tau/pull/830)
  [`086cf9d`](https://github.com/sQVe/tau/commit/086cf9d92448510007f0c98100ce13b567f1841f) Thanks
  [@sQVe](https://github.com/sQVe)! - Refuse a worker report that cites only a copy of the full
  check log, such as `<log>.bak`, instead of the log path itself.

- [#835](https://github.com/sQVe/tau/pull/835)
  [`9c01224`](https://github.com/sQVe/tau/commit/9c01224dfc549fcc1993134081ac1b5b8aa41365) Thanks
  [@sQVe](https://github.com/sQVe)! - A focused `run_tests` run now selects a decision-table test by
  the name written in the table, however long it is. Vitest renders an `it.each` `$name` through
  chai's display, which wraps the value in quotes and cuts it short, so the exact name filter never
  matched the name Vitest registered. The focused entry now removes that cut, and Tau accepts a
  requested name with or without the display quotes.

- [#797](https://github.com/sQVe/tau/pull/797)
  [`a1cfc12`](https://github.com/sQVe/tau/commit/a1cfc12e37eb829e2ef1472f34fe3982c8afa1f2) Thanks
  [@sQVe](https://github.com/sQVe)! - Record how a lead answers a handover question. The journey
  adds steps 4 to 6 and the end state for a second question and a dead lead. ADR 0149 records why
  the answer reuses the question ID and who answers an approval-only or design question.

- [#797](https://github.com/sQVe/tau/pull/797)
  [`a1cfc12`](https://github.com/sQVe/tau/commit/a1cfc12e37eb829e2ef1472f34fe3982c8afa1f2) Thanks
  [@sQVe](https://github.com/sQVe)! - Add the `handover-answer` inbox family and save inbox records
  and receipts as version 4.

## 1.3.0

### Minor Changes

- [#757](https://github.com/sQVe/tau/pull/757)
  [`33db242`](https://github.com/sQVe/tau/commit/33db24214319ec75f30da1f934e5fde9d0ef1ed8) Thanks
  [@sQVe](https://github.com/sQVe)! - Decide mode answers eligible `ask_user_question` calls with
  the frozen shadow candidate, so the user sees no dialog. It is off unless `questionGate.decide` is
  set. Each answer saves a decision record, and the `pr` preview lists the current branch's gate
  decisions.

- [#700](https://github.com/sQVe/tau/pull/700)
  [`3b3f2cb`](https://github.com/sQVe/tau/commit/3b3f2cbaa6b44ef4fed6bf83cc931296784ab704) Thanks
  [@sQVe](https://github.com/sQVe)! - The improvement tool gains a `correct` action that turns
  mistakes repeating across tasks into proposed checks, with `pass` and `class` records and a
  version 2 event format. It also gains a `history` action that reads reverts, reviews, and comments
  for the classes it proposes, with reported coverage. The retrospective skill gains a `correct`
  mode that runs the pass.

- [#791](https://github.com/sQVe/tau/pull/791)
  [`6f1fc9f`](https://github.com/sQVe/tau/commit/6f1fc9f776429dbba72dda7ae74468e858b72021) Thanks
  [@sQVe](https://github.com/sQVe)! - `subagent` and `subagent_follow_up` take an optional
  `fullCheck: { owner, reason }` for an editing assignment whose tree cannot pass the full check by
  design. The checkout root must configure a full check command. The worker still runs `full_check`.
  Its `success` report is accepted when it cites the newest record for the current tree and command,
  whether that record passed or failed, even when a newer record of another command exists. The
  report names the owner and the record result. Without the declaration, the gate still requires a
  passing record.

- [#799](https://github.com/sQVe/tau/pull/799)
  [`00a2b98`](https://github.com/sQVe/tau/commit/00a2b984b479c2a03dc159d595e63f5ff106ae66) Thanks
  [@sQVe](https://github.com/sQVe)! - Add the lead-only `plan` tool and show its list above the
  lead's editor.

- [#727](https://github.com/sQVe/tau/pull/727)
  [`7e6b17f`](https://github.com/sQVe/tau/commit/7e6b17facc4589a7aa1ca4183f0c110dd68974c4) Thanks
  [@sQVe](https://github.com/sQVe)! - Load the `coding` instruction set from stomme. A project with
  `stomme.toml` gets its synced general, language, and layer guides. Without `stomme.toml`, Tau
  loads its bundled general guide. Tau reads the guides again at each run, in the main session and
  in workers. A broken installation shows an error notice and a prompt line instead of the guides.
  Tau no longer ships its own coding instructions file. Without `stomme.toml`, Tau loads its bundled
  TypeScript or Rust guide when a session first reads or changes a file of that language. The
  `/rust-rules` command loads the Rust guide, like `/typescript-rules` for TypeScript. In a stomme
  project, the project's language guide loads with the coding guides, and these first-access rules
  stay off.

- [#747](https://github.com/sQVe/tau/pull/747)
  [`4a482e2`](https://github.com/sQVe/tau/commit/4a482e23943c1b8c67e494e1661e21aca71fd76d) Thanks
  [@sQVe](https://github.com/sQVe)! - A fast or deep retrospective may now propose a setup, fixture,
  test-command, CI, or verification change in the reviewed task's own repository when one verified
  incident supports it. The row names the repository, the observed gap, the change, and the past
  failure the change must catch. A redirect re-checks and re-approves the rewritten row or class
  before any work, and the saved review describes the approved rows. A review saves one decision per
  row with the final answer, and always saves an outcome so its Backlog and decision records keep
  their review ID. A stomme-rule finding now reaches Backlog with the stomme repository named.

- [#724](https://github.com/sQVe/tau/pull/724)
  [`97e48f9`](https://github.com/sQVe/tau/commit/97e48f9c3e19679e1805cf60edaf295e558108b2) Thanks
  [@sQVe](https://github.com/sQVe)! - Add the user-file `fallbackModels` config, which registers
  each entry as the virtual model `tau/<name>` and routes to its fallback model from the configured
  consecutive retry until the next user message. An entry that names another `tau/<name>` as its
  primary or fallback is refused.

- [#711](https://github.com/sQVe/tau/pull/711)
  [`ceafe35`](https://github.com/sQVe/tau/commit/ceafe3514c066cfa5662cf3a4028e3a90bba869b) Thanks
  [@sQVe](https://github.com/sQVe)! - Split the manager role into a lead that orchestrates and an
  architect that decides, with role models and an `architect` tool.

### Patch Changes

- [#813](https://github.com/sQVe/tau/pull/813)
  [`040af1d`](https://github.com/sQVe/tau/commit/040af1db2d36f5e74576c125dfedccea4f652805) Thanks
  [@sQVe](https://github.com/sQVe)! - Add a pure `prose` module that reports long sentences, em
  dashes, and curly quotes in Markdown.

- [#721](https://github.com/sQVe/tau/pull/721)
  [`1031a0d`](https://github.com/sQVe/tau/commit/1031a0d4321ee5e4b582534bb174b10fddf1b4b1) Thanks
  [@sQVe](https://github.com/sQVe)! - Adopt stomme 0.1.0: pin the binary with mise, add the shared
  rules check, and replace `@sqve/seam` with `@sqve/stomme-ts-style` 0.3.0. Name call chains and
  ternaries passed as arguments, as the new house rule requires.

- [#806](https://github.com/sQVe/tau/pull/806)
  [`ab6368a`](https://github.com/sQVe/tau/commit/ab6368aea1e2ab64273f69689dddee6b2b780e36) Thanks
  [@sQVe](https://github.com/sQVe)! - Align the plan header with the working row: the header reads
  `── Plan ───`, the label and the step text start in the same column, and each status icon gets a
  leading space.

- [#694](https://github.com/sQVe/tau/pull/694)
  [`d527b6b`](https://github.com/sQVe/tau/commit/d527b6bc524ae80ec32ada23e4ff92df30dea96a) Thanks
  [@sQVe](https://github.com/sQVe)! - Add the `answer-request` inbox family and the `unknown` reply
  kind to the `rpc1` protocol.

- [#809](https://github.com/sQVe/tau/pull/809)
  [`9e13399`](https://github.com/sQVe/tau/commit/9e13399574a5a0f5cec8f12ead0a17fcfb2e2b67) Thanks
  [@sQVe](https://github.com/sQVe)! - Cancel a ticket without the Yes/No dialog when an answered
  `ask_user_question` approval since the latest user message selected an option whose own preview
  has the line `Cancel <ID>` or `Cancel <ID>: <title>`. Every other cancel still asks.

- [#759](https://github.com/sQVe/tau/pull/759)
  [`769ae06`](https://github.com/sQVe/tau/commit/769ae06f608ac6e61d6e7e32621e372035319ae1) Thanks
  [@sQVe](https://github.com/sQVe)! - An architect ask to a live architect that shows no inbox, such
  as during its reload, saves no ask record. The lead is told to ask again instead of the ask
  failing.

- [#798](https://github.com/sQVe/tau/pull/798)
  [`5a6f4c5`](https://github.com/sQVe/tau/commit/5a6f4c5665583f95356be89697109b09e0de609f) Thanks
  [@sQVe](https://github.com/sQVe)! - `architect` `open` and the hidden route of `ask` take the
  architect lock before they start Pi. A second caller is refused before it starts Pi or writes an
  ask record. A one-shot start ticket fences each launch: the lead creates `<token>.lead.<leadPid>`,
  the child renames it to `<token>.lead.<leadPid>.started.<childPid>`, and `exec` keeps that child
  ID for Pi. A caller that abandons a launch cancels the ticket and releases its claim only when the
  rename proves no Pi can run, or when the kernel reports the marker's process gone. `running` and
  `unknown` keep the claim and the marker. The caller stops a taken child by process ID with
  `SIGTERM` and then `SIGKILL`, within one absolute 10 second deadline. Absence from `hc` no longer
  releases a claim, deletes a marker, or refuses a start.

  The caller keeps its own copy of the child's process ID and whether it has seen its adopted
  marker. Neither a later read nor another caller's lock changes that copy. After the architect
  takes the claim over, it renames its marker to `<token>.lead.<leadPid>.adopted.<childPid>` and
  keeps it. The caller counts the child as adopted when it has seen its own adopted marker, or when
  the live lock holder's process ID is the child's. A different token or process ID is never its
  child's takeover. Adoption ends the fence: after it, the fence never signals the child, and the
  claim release decision receives `adopted: true`. A hidden ask whose launch reply gives no address
  but whose child adopted waits on the child's process ID instead of abandoning it, then reports
  from its locked record.

  A sweep deletes a started marker whose process is gone, even when its finished terminal was
  removed, and otherwise refuses with the process ID. A `.started` name without a valid process ID
  refuses with the marker path. An adopted marker refuses a later start until the kernel reads its
  child as gone. Once the child is gone, a live lead keeps the marker as its evidence. The sweep
  leaves the marker while its child or its lead is running or unknown, and deletes it only when the
  kernel reads both as gone. The lead deletes its own markers once its child is gone, so it always
  settles a hidden ask whose Pi stopped without its shutdown handler. Hidden ask records change only
  while they are `running`, under the per-ask lock, so `sent`, `timeout`, and `failed` are final.
  The lead reports `timeout` and `sent` from the locked record after its wait. A hidden ask enforces
  its own deadline, and a reader repairs a running ask whose recorded terminal has ended.

- [#784](https://github.com/sQVe/tau/pull/784)
  [`905609a`](https://github.com/sQVe/tau/commit/905609aa7e39ed3a4612377e7a9ea085b405ed06) Thanks
  [@sQVe](https://github.com/sQVe)! - A visible architect that ends without a final handover now
  sends its lead one inbox note with its terminal and last record, so the lead can resume the
  session or ask the user instead of waiting.

- [#717](https://github.com/sQVe/tau/pull/717)
  [`3c7d864`](https://github.com/sQVe/tau/commit/3c7d86480a861bfe7dfb2222657699fb18bc1231) Thanks
  [@sQVe](https://github.com/sQVe)! - Let `architect` `ask` queue the question in the inbox of a
  live architect in this checkout. The architect answers with `architect` `answer` and the ask ID,
  and the answer reaches only the lead session that asked. An `unknown` ask retries with `askId` and
  the same message ID. The architect saves a question only while it holds the lock the lead saw, and
  it checks this at the moment the message is published. It cannot send its final handover while an
  ask is open. A close waits up to 10 seconds for answers and saves that are still in flight. It
  sends an answer with an unknown outcome once more, then tells the lead to ask again about each ask
  that is still open. A refused resend keeps an unknown ask open, because the first copy may still
  be saved.

- [#789](https://github.com/sQVe/tau/pull/789)
  [`ded0d8a`](https://github.com/sQVe/tau/commit/ded0d8ab92d07ddd98abfc76dc9afc2fa6cd75b6) Thanks
  [@sQVe](https://github.com/sQVe)! - `architect open` now refuses a terminal that the saved record
  ties to a previous lock generation. It compares the record's lock token with the live lock holder
  before reusing the terminal.

- [#718](https://github.com/sQVe/tau/pull/718)
  [`6d89d63`](https://github.com/sQVe/tau/commit/6d89d630ac3dafe6af15093b20e6621c90221780) Thanks
  [@sQVe](https://github.com/sQVe)! - `architect` `open` starts the architect in a pane to the right
  of the lead, in the lead's space, instead of a new herdr-app space. It takes the user's `request`
  and puts it in the architect's first message. It reports a live visible architect instead of
  starting a second one, only while that architect holds the lock, and it never reuses a hidden
  `ask` terminal. `open` starts the architect in a new space when the lead terminal has no herdr-app
  space.

- [#804](https://github.com/sQVe/tau/pull/804)
  [`f38e04c`](https://github.com/sQVe/tau/commit/f38e04c74041d9eb4a8f3574897196616b51fda6) Thanks
  [@sQVe](https://github.com/sQVe)! - `architect` `open` and `ask` refuse while an adopted start
  marker names a live process, and name its process ID. A reload keeps the architect lock and hands
  its token to the next runtime in the same process, so the lock never reads free while Pi replaces
  the runtime. A `/resume` into another checkout releases the old checkout's lock and takes the new
  checkout's lock.

- [#745](https://github.com/sQVe/tau/pull/745)
  [`cd77707`](https://github.com/sQVe/tau/commit/cd77707bae9914cfa547fed84694cae5696e1f09) Thanks
  [@sQVe](https://github.com/sQVe)! - `architect` `open` splits the architect to the right of the
  lead in one Herdr command. The lead stays on the left and the architect on the right in the lead's
  tab, and no second layout command moves the panes after the split.

- [#808](https://github.com/sQVe/tau/pull/808)
  [`d401364`](https://github.com/sQVe/tau/commit/d401364dcedca55b3f2cbf5d5b3cf92379d9e24e) Thanks
  [@sQVe](https://github.com/sQVe)! - Decide mode asks a call with more than one question. It also
  sends about one in five decisions it would have made to the dialog, so the shadow records can
  cover the calls the gate answers.

- [#766](https://github.com/sQVe/tau/pull/766)
  [`3291df3`](https://github.com/sQVe/tau/commit/3291df3ae1d3d2fc0d5604e857a5abba08215f33) Thanks
  [@sQVe](https://github.com/sQVe)! - Tau reads stomme guide links with a Markdown tokenizer,
  decodes encoded paths, and reports a link to a missing heading.

- [#730](https://github.com/sQVe/tau/pull/730)
  [`675bfb6`](https://github.com/sQVe/tau/commit/675bfb6d4f83c3aca5fc21b562d3ec34ff95c460) Thanks
  [@sQVe](https://github.com/sQVe)! - A Pi process starts its inbox only when it is in the
  foreground process group of its terminal, so a Pi started from a session's shell tool no longer
  removes the session's `tau.inbox` label.

- [#790](https://github.com/sQVe/tau/pull/790)
  [`bd46122`](https://github.com/sQVe/tau/commit/bd4612212e1154aa4a2bdb6db3e6b3b577412b42) Thanks
  [@sQVe](https://github.com/sQVe)! - Add a code-quality rule that a finding which removes or moves
  a test must map each claim to a surviving assertion before it says coverage stays, and a
  caller-owned claim needs an assertion through the same caller.

- [#755](https://github.com/sQVe/tau/pull/755)
  [`a2624af`](https://github.com/sQVe/tau/commit/a2624af6de4d1fd03abf743ac333003c0ba3c70b) Thanks
  [@sQVe](https://github.com/sQVe)! - Stop the improvement sweep at session shutdown. A session
  shutdown aborts a running sweep and waits for it to save its progress, so nothing in the agent
  directory changes after the session ends.

- [#823](https://github.com/sQVe/tau/pull/823)
  [`05a9af8`](https://github.com/sQVe/tau/commit/05a9af8213a6cad2efde95cc12f76d921f941d9c) Thanks
  [@sQVe](https://github.com/sQVe)! - Count only the deadline warning's timer in the worker deadline
  warning tests. Git arms a timer to drain a child's streams when the child exits, and the worker
  scan runs git without the test awaiting it, so a count of every pending timer failed the mutation
  dry run under load.

- [#828](https://github.com/sQVe/tau/pull/828)
  [`2c118e8`](https://github.com/sQVe/tau/commit/2c118e81fa9808934150d856d518e859a28472af) Thanks
  [@sQVe](https://github.com/sQVe)! - Fail the dialog resize test when the message keeps the old
  width. The test changed the height and width together and asserted only row counts, so a render at
  the old width still passed. It now holds the height fixed and wraps a message line only at the
  narrower width, and a second test keeps the height-change coverage.

- [#680](https://github.com/sQVe/tau/pull/680)
  [`0280b14`](https://github.com/sQVe/tau/commit/0280b14c3cc458ef1e382fb556f06c61638e9644) Thanks
  [@sQVe](https://github.com/sQVe)! - draft_review writes request.json version 2. It names the
  requesting manager's hc terminal (managerTerminal, null outside hc) and the absolute
  stagingDirectory, and allows an optional reviewedItem. Version 1 requests are retired.

- [#735](https://github.com/sQVe/tau/pull/735)
  [`84d1c69`](https://github.com/sQVe/tau/commit/84d1c69f3b3120c8550892d4d21b0bb1851f8e7b) Thanks
  [@sQVe](https://github.com/sQVe)! - `ticket` `read` finds an unrecorded duplicate of a new ticket
  with an exact-title lookup of open issues instead of a loose search. Many loose matches no longer
  refuse every new ticket.

- [#736](https://github.com/sQVe/tau/pull/736)
  [`bbf0ba5`](https://github.com/sQVe/tau/commit/bbf0ba55b61d6ba23e14b05616d2bc5aa32ab8a8) Thanks
  [@sQVe](https://github.com/sQVe)! - Add a workflow rule to fix a found defect at its cause in its
  own space, or file a bug ticket when it cannot be fixed now. A failing check gets its cause fixed,
  or a bug ticket when the fix cannot happen now, never a skipped check or a resource cap that hides
  the cause. The fix-bug skill files that ticket through the `tracker` skill and needs none for a
  defect it fixes, unless the user asks.

- [#699](https://github.com/sQVe/tau/pull/699)
  [`9ecd56c`](https://github.com/sQVe/tau/commit/9ecd56c442675cc8a914ed1fda1eca99b9a96e2a) Thanks
  [@sQVe](https://github.com/sQVe)! - The `improvement` tool's `record` action saves a reviewed
  task's `review`, `backlog`, and `decision` events in the task's project root, which those calls
  now take as a required `projectRoot`, not in the reviewing session's project. The retrospective
  skill passes the `projectRoot` that `task` returns, so a review of another project's task reaches
  that project's status and sweep.

- [#702](https://github.com/sQVe/tau/pull/702)
  [`d499bab`](https://github.com/sQVe/tau/commit/d499bab9d60833946858e32c6ed8fefa45d918d4) Thanks
  [@sQVe](https://github.com/sQVe)! - The `improvement` tool's `status` action skips an event file
  it cannot read and lists it in `gaps` with its path and reason. The other readable events still
  produce the status. A failed event read now counts as correct due instead of nothing due.

- [#716](https://github.com/sQVe/tau/pull/716)
  [`7c43e9c`](https://github.com/sQVe/tau/commit/7c43e9cefcef59c1b67183234c563ec29ab17526) Thanks
  [@sQVe](https://github.com/sQVe)! - The visible architect closes only after a queued `handover`
  send with `final: true`. Other queued sends keep it running, and `final` is refused outside
  `send`.

- [#792](https://github.com/sQVe/tau/pull/792)
  [`6ead569`](https://github.com/sQVe/tau/commit/6ead5697ac2c5a11b1e2c3e9be08b52665bf1f6d) Thanks
  [@sQVe](https://github.com/sQVe)! - Lead, architect, and worker terminals carry a tau.role label.

- [#737](https://github.com/sQVe/tau/pull/737)
  [`91cf1aa`](https://github.com/sQVe/tau/commit/91cf1aafcc89172d745251032f96effc73983ce0) Thanks
  [@sQVe](https://github.com/sQVe)! - The workflow instructions tell agents to give a new space its
  task in its start brief or request, to end a blocked handover session before restarting it with
  the answer in its brief, and to send the answer only after the architect's run ends.

- [#793](https://github.com/sQVe/tau/pull/793)
  [`34c455b`](https://github.com/sQVe/tau/commit/34c455b26b09649ae3f56531ef188898d41510e9) Thanks
  [@sQVe](https://github.com/sQVe)! - Add the `handover-question` inbox family. The receiver saves
  it in inbox record version 3, still reads versions 1 and 2, and shows a fixed question line above
  the question text.

- [#691](https://github.com/sQVe/tau/pull/691)
  [`42ee331`](https://github.com/sQVe/tau/commit/42ee3315b2564d0c371c935a02c03ed337716f31) Thanks
  [@sQVe](https://github.com/sQVe)! - The `handover` tool's `start` action takes an optional `model`
  as provider/model-id, so the new Pi runs on that model instead of the default. A malformed,
  disallowed, or unknown model is refused before anything starts.

- [#771](https://github.com/sQVe/tau/pull/771)
  [`9c90a31`](https://github.com/sQVe/tau/commit/9c90a319a5388bc923ade656190c52faa9d6eec9) Thanks
  [@sQVe](https://github.com/sQVe)! - `questionGate` accepts unknown keys at any depth and warns
  once per session with the file and the full key path, as other config blocks do. A wrong type or a
  missing required field still fails the block with the same message.

- [#701](https://github.com/sQVe/tau/pull/701)
  [`485c1b6`](https://github.com/sQVe/tau/commit/485c1b60884a175d7754a59332beec8ca1e8530e) Thanks
  [@sQVe](https://github.com/sQVe)! - Tests that write improvement events can no longer write
  outside their temporary directory. A wrong project root or agent directory now fails before
  creating any file.

- [#783](https://github.com/sQVe/tau/pull/783)
  [`d5426b0`](https://github.com/sQVe/tau/commit/d5426b021c3424c4a002a449b8c1f1a4e652426b) Thanks
  [@sQVe](https://github.com/sQVe)! - Record the lead's terminal and session as the sender on a
  `handover` message. The inbox saves it in record version 2, still reads version 1, and shows the
  sender line above the handover text.

- [#765](https://github.com/sQVe/tau/pull/765)
  [`53ddb27`](https://github.com/sQVe/tau/commit/53ddb27af72084ccb5a369bef1fe38400db1b06c) Thanks
  [@sQVe](https://github.com/sQVe)! - A Pi that shuts down no longer removes the `tau.inbox` label
  that a replacement Pi on the same terminal just wrote.

- [#817](https://github.com/sQVe/tau/pull/817)
  [`1ca11dc`](https://github.com/sQVe/tau/commit/1ca11dcc25c47597ced117b19c42cff06e42519f) Thanks
  [@sQVe](https://github.com/sQVe)! - A session that starts before its terminal reports it in the
  foreground now advertises its inbox once it does. A session that never becomes the foreground
  process shows one notice that it has no inbox and why, instead of staying silent.

- [#762](https://github.com/sQVe/tau/pull/762)
  [`9cefb75`](https://github.com/sQVe/tau/commit/9cefb75d048b4c24ada2bfe45d643343fcafcaac) Thanks
  [@sQVe](https://github.com/sQVe)! - An inbox shutdown during startup closes the socket and removes
  the label.

- [#760](https://github.com/sQVe/tau/pull/760)
  [`c5e6a08`](https://github.com/sQVe/tau/commit/c5e6a084be4e75ecdd85eae1f3c503b0e10a8cb8) Thanks
  [@sQVe](https://github.com/sQVe)! - Read the instruction sets from a directory the caller passes.
  The extension still loads its bundled sets, so a session started from any working directory reads
  the same files.

- [#794](https://github.com/sQVe/tau/pull/794)
  [`f79d072`](https://github.com/sQVe/tau/commit/f79d072c3d95f185e45639e546c9646718d64587) Thanks
  [@sQVe](https://github.com/sQVe)! - The lead asks the architect, not the user, when the architect
  gate is unsure.

- [#815](https://github.com/sQVe/tau/pull/815)
  [`9411e48`](https://github.com/sQVe/tau/commit/9411e48f2262e992e2fd287c49da75acec0bf5ab) Thanks
  [@sQVe](https://github.com/sQVe)! - Add a deterministic check before a lead turn settles. When the
  final text asks the user to approve or do a step, Tau appends one displayed reminder and continues
  the turn, so the lead can finish the step its work already settled. A choice question, a plain
  report, a non-lead session, an errored or aborted run, and a second hand-back since the last user
  message still settle. The check makes no model call.

- [#801](https://github.com/sQVe/tau/pull/801)
  [`c01086d`](https://github.com/sQVe/tau/commit/c01086d354443f87f19cd22940cb9e3f5eeeb808) Thanks
  [@sQVe](https://github.com/sQVe)! - Tell a lead to keep its plan current with `plan` while the
  work has steps, and to mark a step completed as its agent ticket finishes.

- [#779](https://github.com/sQVe/tau/pull/779)
  [`828584c`](https://github.com/sQVe/tau/commit/828584cfc3b2ac3dad70ad7055426305d343f2eb) Thanks
  [@sQVe](https://github.com/sQVe)! - Remove lead and architect guidelines that another message,
  tool description, or skill already delivers. Split worker briefs between the roles: the lead
  writes launch briefs, and the architect writes the ticket bodies workers start from. Every
  architect session the lead opens now ends with one final handover to the lead.

- [#821](https://github.com/sQVe/tau/pull/821)
  [`a2f2c1c`](https://github.com/sQVe/tau/commit/a2f2c1c174b887b28fe97bfc9d6bfa66daa70474) Thanks
  [@sQVe](https://github.com/sQVe)! - Load the JSON reporter for `run_tests` from the project's own
  Vitest, so a project that pins a release without the `vitest/reporters` entry, such as Vitest 5,
  records its RED and GREEN observations instead of failing to load Tau's reporter.

- [#753](https://github.com/sQVe/tau/pull/753)
  [`c7f57a2`](https://github.com/sQVe/tau/commit/c7f57a2882bf234d3d869aae77d65f0eff9012f9) Thanks
  [@sQVe](https://github.com/sQVe)! - Load one generated bundle of Tau's registration when its input
  hash matches the package, and fall back to the TypeScript source otherwise. The build runs in
  `prepare`, `pnpm build:tau`, and before the test stage of `pnpm check`, so a Pi Git install builds
  it without devDependencies or Pi peer packages. It refuses a source module whose suffix the hash
  does not cover, so a file such as `.cjs` cannot leave a stale bundle in place.

- [#734](https://github.com/sQVe/tau/pull/734)
  [`11b2f23`](https://github.com/sQVe/tau/commit/11b2f23b1a640298aee96bd1ce14c57557b7855f) Thanks
  [@sQVe](https://github.com/sQVe)! - Record the holder's hc terminal in the file lock owner record.
  Add `holdFileLock`, which refuses at once with the live holder, and use it for the architect lock.

- [#751](https://github.com/sQVe/tau/pull/751)
  [`ec3462c`](https://github.com/sQVe/tau/commit/ec3462cc3e57c2b9dc4b453cfa71d9f672c47328) Thanks
  [@sQVe](https://github.com/sQVe)! - Lock each worker folder sweep on its agent directory. The
  sweep now takes `.tau-worker-folder-sweep.lock` before reading the terminal list and the folders,
  and holds it through marker writes and removals. A sweep that read a snapshot as unused can no
  longer write that stale marker after another manager's launch cleared it. The unused window starts
  after a sweep gets the lock, so a wait never backdates a new marker. A follow-up that reuses a
  package snapshot waits for the same lock before it starts, clears the snapshot's old marker, and
  keeps the lock through the terminal request. It restores the old marker when the start fails
  definitely. Launches still start their sweep without waiting.

- [#714](https://github.com/sQVe/tau/pull/714)
  [`3537ed8`](https://github.com/sQVe/tau/commit/3537ed8512d49aa9e8a9f2e35c6adaf033bc113f) Thanks
  [@sQVe](https://github.com/sQVe)! - The manager does the work it can do: it fixes a found bug in
  its own space, makes the tracker status change it can make, and treats an effectively accepted
  proposal as decided.

- [#795](https://github.com/sQVe/tau/pull/795)
  [`10c2832`](https://github.com/sQVe/tau/commit/10c2832c06ce4826ca8bbc32499a56b8e3497c69) Thanks
  [@sQVe](https://github.com/sQVe)! - Handover tabs are named after their work, such as
  `lead: engine moves to`.

- [#742](https://github.com/sQVe/tau/pull/742)
  [`6b272ef`](https://github.com/sQVe/tau/commit/6b272efe43313eb101da186f466068572a169899) Thanks
  [@sQVe](https://github.com/sQVe)! - Tabs that Tau opens are named by role: `lead` for a `handover`
  `start`, and `architect` for an architect that `architect` `open` starts in its own space.

- [#696](https://github.com/sQVe/tau/pull/696)
  [`60b3bee`](https://github.com/sQVe/tau/commit/60b3bee18ad9fecf7e8f5784c9c6f56dce76d455) Thanks
  [@sQVe](https://github.com/sQVe)! - Test suites register their temporary-directory and environment
  cleanup through one suite cleanup helper. Vitest ignored cleanup registered inside `beforeAll`, so
  nextest target and basic-crate folders accumulated in `/tmp`. A lint rule now rejects `afterAll`
  registered inside another hook.

- [#775](https://github.com/sQVe/tau/pull/775)
  [`4ae2a96`](https://github.com/sQVe/tau/commit/4ae2a96b57259095289fe580cec9c7dca16a49b6) Thanks
  [@sQVe](https://github.com/sQVe)! - Read only the question gate config section each command uses.
  The historical scorer no longer fails on an invalid shadow block, while shadow consumers still
  validate it.

- [#807](https://github.com/sQVe/tau/pull/807)
  [`abbcf30`](https://github.com/sQVe/tau/commit/abbcf30b539420afbe9f868fda332f37d64fb317) Thanks
  [@sQVe](https://github.com/sQVe)! - Pad the plan step icons: each status icon now has two columns
  of space after it, so a terminal that draws the icon two cells wide still leaves one visible space
  before the step text. The header grows with the gap, so the `Plan` label and the step text keep
  starting in the same column.

- [#754](https://github.com/sQVe/tau/pull/754)
  [`9618aec`](https://github.com/sQVe/tau/commit/9618aec434566c9279a2ab1d8c5dd010fdb69996) Thanks
  [@sQVe](https://github.com/sQVe)! - Tau now builds against pi 1.6.0.

- [#801](https://github.com/sQVe/tau/pull/801)
  [`c01086d`](https://github.com/sQVe/tau/commit/c01086d354443f87f19cd22940cb9e3f5eeeb808) Thanks
  [@sQVe](https://github.com/sQVe)! - The plan list above the lead's editor now starts with a
  `─ Plan ─…` border and marks each step with a Nerd Font status circle. Completed steps are drawn
  in gray.

- [#746](https://github.com/sQVe/tau/pull/746)
  [`e2b41c1`](https://github.com/sQVe/tau/commit/e2b41c1b1e762726226e43f73872b0006953e1b1) Thanks
  [@sQVe](https://github.com/sQVe)! - Route the findings left after a lead's one fix review by
  priority instead of asking the user for a disposition. The lead fixes P1 findings in the branch,
  files each P2 and P3 finding as a follow-up ticket, and lists those tickets in the pull request
  body. The three existing approvals still apply.

- [#709](https://github.com/sQVe/tau/pull/709)
  [`e2218c2`](https://github.com/sQVe/tau/commit/e2218c2c97bd59d7a0d5e1d9607b3d6b52533023) Thanks
  [@sQVe](https://github.com/sQVe)! - The pr skill's body rules describe only the change as it
  ships. They leave out earlier versions, review rounds, regressions found and fixed during the
  task, and build order. Internal ticket references follow the repository's rule.

- [#740](https://github.com/sQVe/tau/pull/740)
  [`d93b9a6`](https://github.com/sQVe/tau/commit/d93b9a64d3d88516df4ad202b21426dc627aeb2b) Thanks
  [@sQVe](https://github.com/sQVe)! - Probe each repository's object format and bare state at most
  once per operation, and read the check state once per evidence read. A standalone `pr` `coverage`
  read is one operation. A new operation probes again, so a repository replaced at the same path is
  read with its new format. A probe that fails is not remembered, so the next call asks Git again.
  The pr evidence tests spawn fewer Git processes per pr evidence read.

- [#706](https://github.com/sQVe/tau/pull/706)
  [`2e6a50a`](https://github.com/sQVe/tau/commit/2e6a50aa4284062e923186f2cd80a4978451d44e) Thanks
  [@sQVe](https://github.com/sQVe)! - The `pr-feedback` skill reads `pr evidence` for each manual
  verification item after a rebase, and reruns a stale item or reports it as not run before
  recommending merge. A review that did not complete, or whose state is failed or contradictory, is
  now unknown and reported as a limitation instead of clean.

- [#758](https://github.com/sQVe/tau/pull/758)
  [`1e1ce38`](https://github.com/sQVe/tau/commit/1e1ce38e6d5307956b7f187c967da21db3cffa65) Thanks
  [@sQVe](https://github.com/sQVe)! - A Tau session with project settings, started without
  `--approve`, now advertises its inbox.

- [#813](https://github.com/sQVe/tau/pull/813)
  [`040af1d`](https://github.com/sQVe/tau/commit/040af1db2d36f5e74576c125dfedccea4f652805) Thanks
  [@sQVe](https://github.com/sQVe)! - Add `scripts/proseReport.ts`, which runs the prose check over
  saved session replies and named text files and prints a Markdown precision report.

- [#785](https://github.com/sQVe/tau/pull/785)
  [`f259134`](https://github.com/sQVe/tau/commit/f2591342e37bdd4591a128b5f92b4f9e3316a768) Thanks
  [@sQVe](https://github.com/sQVe)! - Tell the manager to read each item's state from its own
  source: repository metadata for archived state, open PRs for finished work, and live terminals for
  running work.

- [#820](https://github.com/sQVe/tau/pull/820)
  [`005feae`](https://github.com/sQVe/tau/commit/005feae69f493b2ae1f9ec9e46b57e291a53461c) Thanks
  [@sQVe](https://github.com/sQVe)! - A read-only code review no longer starts the posting routine
  before the user approves changing the review's scope. The read-only guard in step 8 now decides
  before every action in that step, and the posting route claims precedence only over the triage
  actions.

- [#727](https://github.com/sQVe/tau/pull/727)
  [`7e6b17f`](https://github.com/sQVe/tau/commit/7e6b17facc4589a7aa1ca4183f0c110dd68974c4) Thanks
  [@sQVe](https://github.com/sQVe)! - Add the stomme 0.2.0 guide bundle under `vendor/stomme/`, a
  reader that checks a synced guide folder against its `.sync-record.toml`, and a resolver that
  turns a working directory into a guide snapshot with a digest.

- [#731](https://github.com/sQVe/tau/pull/731)
  [`244557a`](https://github.com/sQVe/tau/commit/244557a8c91fd70bf8d5dc575f1b830f3ac79fa0) Thanks
  [@sQVe](https://github.com/sQVe)! - Redact secret environment values from every tool result, in
  the main session and in workers.

- [#802](https://github.com/sQVe/tau/pull/802)
  [`0588890`](https://github.com/sQVe/tau/commit/0588890b9ce5da0ab44de008363c42a72dc6c9d5) Thanks
  [@sQVe](https://github.com/sQVe)! - Refuse a `handover` `start` without `space` when the checkout
  folder already has a herdr space, and name each space so the caller can reuse one. Pass
  `newSpace: true` to create another space. The result reports `spaceStatus` as `created` or
  `reused`.

- [#734](https://github.com/sQVe/tau/pull/734)
  [`11b2f23`](https://github.com/sQVe/tau/commit/11b2f23b1a640298aee96bd1ce14c57557b7855f) Thanks
  [@sQVe](https://github.com/sQVe)! - Refuse a second Pi that opens a session file another Pi holds.
  The second Pi shows the holder's terminal and exits before other Tau handlers run, so it no longer
  takes over the first Pi's inbox label. `/resume` onto a held session file is cancelled.

- [#824](https://github.com/sQVe/tau/pull/824)
  [`d401f6a`](https://github.com/sQVe/tau/commit/d401f6a4b317527f32f71cf71c8200e24a264e50) Thanks
  [@sQVe](https://github.com/sQVe)! - A Pi start now refuses a folder whose `.git` pointer names a
  missing path, with `start folder is not a Git checkout`. The guard asks Git instead of trusting
  the `.git` entry, so a bare repository and a linked worktree still start.

- [#748](https://github.com/sQVe/tau/pull/748)
  [`7f1a7e0`](https://github.com/sQVe/tau/commit/7f1a7e032608ae22468f5ebb6461c333236fffcc) Thanks
  [@sQVe](https://github.com/sQVe)! - Keep a refused live ask recoverable when the record update
  after the refusal fails. The lead sees the refusal and the ask ID. It can restore record access
  and call `architect ask` with that ID in the same session, which marks the ask failed without
  resending the question. If the repair observes the ask lock held, it stops waiting and asks the
  lead to retry the same ID after the lock releases. A repair that still fails reports the failure
  without claiming the ask is still sending. The failed record no longer blocks the architect's
  final handover.

- [#778](https://github.com/sQVe/tau/pull/778)
  [`64182cc`](https://github.com/sQVe/tau/commit/64182ccec32f9b2b97290a872353fca0ecc5e18d) Thanks
  [@sQVe](https://github.com/sQVe)! - A `tau.json` that is valid JSON but not an object, such as
  `[]` or `null`, now fails every config read with
  `Invalid Tau config <path>: not a JSON object (found <kind>).` Before, some readers reported a
  misleading error about the field they were reading.

- [#724](https://github.com/sQVe/tau/pull/724)
  [`97e48f9`](https://github.com/sQVe/tau/commit/97e48f9c3e19679e1805cf60edaf295e558108b2) Thanks
  [@sQVe](https://github.com/sQVe)! - Report the user `tau.json` `fallbackModels` errors and
  warnings on standard error when Tau starts, so print mode, RPC mode, and `--list-models` show a
  refused user entry. A repository `tau.json` setting is not covered by this report.

- [#710](https://github.com/sQVe/tau/pull/710)
  [`5493218`](https://github.com/sQVe/tau/commit/5493218fc7d0ae5ca32d1536ef92084e529cc843) Thanks
  [@sQVe](https://github.com/sQVe)! - `mutation_check` reads `totals.timeout` from the mutation
  report and prints a line when mutants timed out, because Stryker counts a timed-out mutant as
  killed and an overloaded machine hides survivors.

- [#781](https://github.com/sQVe/tau/pull/781)
  [`f4a2304`](https://github.com/sQVe/tau/commit/f4a23047f413e77eab46b5a6fe906eabe6b33c57) Thanks
  [@sQVe](https://github.com/sQVe)! - Report a question gate config or allowlist refusal once per
  session instead of dropping it. A decide config refusal asks the dialog as usual and writes no
  decision record. A refused shadow model skips shadow sampling for that dialog, with no judge call
  and no shadow record.

- [#741](https://github.com/sQVe/tau/pull/741)
  [`95eb7f5`](https://github.com/sQVe/tau/commit/95eb7f57c38ab3073815ca7e9c9c599915a94fd3) Thanks
  [@sQVe](https://github.com/sQVe)! - Add a workflow rule to report status in the user's terms:
  answer the feature the workspace exists for, and name each piece of work by what it does instead
  of by its ticket identifier alone.

- [#724](https://github.com/sQVe/tau/pull/724)
  [`97e48f9`](https://github.com/sQVe/tau/commit/97e48f9c3e19679e1805cf60edaf295e558108b2) Thanks
  [@sQVe](https://github.com/sQVe)! - Reset the once-per-session config notices in one place at
  session start, so a notice that one feature reports early in a session is not reported again by a
  later feature.

- [#723](https://github.com/sQVe/tau/pull/723)
  [`8209e8f`](https://github.com/sQVe/tau/commit/8209e8fc9e2e1f215ed6478d45c50b31c5ba19cf) Thanks
  [@sQVe](https://github.com/sQVe)! - The `subagent` tool refuses a launch that sets `model` unless
  the profile is `reviewer` or `checker`. The user `tau.json` sets the model for every other
  profile.

- [#786](https://github.com/sQVe/tau/pull/786)
  [`e4868d0`](https://github.com/sQVe/tau/commit/e4868d0cc2b6d24a1cf60d077c2f65c4b8cf3dc4) Thanks
  [@sQVe](https://github.com/sQVe)! - Tell the lead to send a changed design fact to the architect
  before it writes plan text, ticket bodies, or acceptance criteria.

- [#811](https://github.com/sQVe/tau/pull/811)
  [`f8ce758`](https://github.com/sQVe/tau/commit/f8ce758dd448e3ee0fc84c909f98a6fd221c0477) Thanks
  [@sQVe](https://github.com/sQVe)! - GitHub review comments now follow one shared style with
  invented samples. Code review can post them as a pending review on another person's pull request
  when the user asks.

- [#773](https://github.com/sQVe/tau/pull/773)
  [`3d51e36`](https://github.com/sQVe/tau/commit/3d51e367799b2a1cd6dc2a9ea76e8003ad34e979) Thanks
  [@renovate](https://github.com/apps/renovate)! - Update cc-safety-net to 2.8.2. The worker fixture
  now proves Safety Net with `git -C delete-fixture clean -fdx`, a command 2.8.2 still blocks.

- [#752](https://github.com/sQVe/tau/pull/752)
  [`2cb936d`](https://github.com/sQVe/tau/commit/2cb936dc0d2acddedb0e24011fa965fc5dfdb178) Thanks
  [@sQVe](https://github.com/sQVe)! - `pnpm question-gate-score --shadow` reports the frozen shadow
  candidate's agreement, a session-aware 95% lower bound, potential dialogs saved, and judge time.
  It reads only shadow records, makes no model calls, and takes no launch decision.

- [#749](https://github.com/sQVe/tau/pull/749)
  [`189d06b`](https://github.com/sQVe/tau/commit/189d06bd57ccc8c4c60d2f4b787a3d8a8a13cf41) Thanks
  [@sQVe](https://github.com/sQVe)! - Add `pnpm question-gate-score`. It judges the user's past
  eligible questions with the configured classifier and panel, each with and without past examples.
  It reports decide share and agreement at cutoffs from 0.50 to 1.00, the lowest tuning cutoff that
  reaches 95% agreement, and that cutoff's held-out result. It explores only and sets no launch
  cutoff.

- [#805](https://github.com/sQVe/tau/pull/805)
  [`99d1409`](https://github.com/sQVe/tau/commit/99d140995889c335a4414fe0b9b329fc0dfd74df) Thanks
  [@sQVe](https://github.com/sQVe)! - A hidden `ask` whose launch reply is lost now settles from one
  fence outcome, `cancelled`, `gone`, `adopted`, or `unresolved`, computed once and shared by every
  caller. The lead writes its ask record as failed only for `cancelled` or `gone`, so a child that
  adopts after the last early read can still save and return its answer. `adopted` waits on the
  child's process ID, and `unresolved` leaves the record running with the unconfirmed-stop detail
  because the child may still adopt and answer. An answer the child already saved wins over that
  kept-claim result. A release or read failure is reported beside the outcome.

  `open` uses the same outcome: `adopted` is a takeover, even when adoption happens after the wait
  expires; `cancelled` and `gone` report the launch error; and `unresolved` reports the kept claim.
  The fence now waits for the takeover itself, so no caller reads adoption or passes adoption and
  stop facts in.

- [#713](https://github.com/sQVe/tau/pull/713)
  [`cc65c6d`](https://github.com/sQVe/tau/commit/cc65c6dbf85d743f27555ed8ecd51327032f74ec) Thanks
  [@sQVe](https://github.com/sQVe)! - The `improvement` tool resolves a task's project root with
  `findSharedRepositoryRoot`, so every worktree shares one repository root. A conventional bare
  repository now resolves to itself, not its parent directory.

- [#796](https://github.com/sQVe/tau/pull/796)
  [`d66d836`](https://github.com/sQVe/tau/commit/d66d83647949391f4a5a96081979067154111b88) Thanks
  [@sQVe](https://github.com/sQVe)! - Give each worker a short scratch `TMPDIR` at
  `<agentDirectory>/tmp/ws/<first 8 hex of the assignment ID>`, so `browser` and `qa` workers can
  start Chrome without a `Socket path too long` error. You may delete the old
  `<agentDirectory>/tmp/tau-worker-scratch` folders only after all workers launched before the
  upgrade have stopped.

- [#812](https://github.com/sQVe/tau/pull/812)
  [`57e8fa5`](https://github.com/sQVe/tau/commit/57e8fa5e7ff433c3f93d61d9203cdbe966403e5a) Thanks
  [@sQVe](https://github.com/sQVe)! - The lead's system prompt now lists its current plan on every
  run, also after a compaction, and lists nothing when there is no plan or every step is completed.
  A worker report to a lead with a plan now ends with the plan and a reminder to update it.

- [#722](https://github.com/sQVe/tau/pull/722)
  [`84abefc`](https://github.com/sQVe/tau/commit/84abefcab4ecaaf3b9d9cd2b0ee8a8f9ea0fb419) Thanks
  [@sQVe](https://github.com/sQVe)! - An architect session launches and resumes workers. The
  skill-tools launch check now skips a listed tool that the session's role never registers, such as
  the `architect` tool outside the lead role. A lead session that lacks a listed tool still gets the
  `/reload` refusal. An architect session can launch only investigation workers. A worker profile
  that loads a skill listing a lead-only tool now starts without that tool.

- [#819](https://github.com/sQVe/tau/pull/819)
  [`baa8a02`](https://github.com/sQVe/tau/commit/baa8a0238d3bba8b991f220141ac228e2a3c43bd) Thanks
  [@sQVe](https://github.com/sQVe)! - Read a slice as merged only when a linked pull request closes
  it. A pull request that only mentions the slice no longer hides it from `start_slice` read or from
  the slice read's merged flag.

- [#818](https://github.com/sQVe/tau/pull/818)
  [`4c899a5`](https://github.com/sQVe/tau/commit/4c899a5be69cda5c0435a671ba3a64e130aad4f7) Thanks
  [@sQVe](https://github.com/sQVe)! - Slug a Markdown heading from its rendered text, so a character
  reference and link markup inside a heading resolve to the same fragment GitHub uses.

- [#719](https://github.com/sQVe/tau/pull/719)
  [`7d42e27`](https://github.com/sQVe/tau/commit/7d42e2701c6aabd32a7d3fc9a3edf036f5bd94ff) Thanks
  [@sQVe](https://github.com/sQVe)! - The retrospective skill's deep-mode tooling lens and the
  configuration examples name `gpt-6.2-sol` in place of `gpt-6.1-sol`.

- [#744](https://github.com/sQVe/tau/pull/744)
  [`6089850`](https://github.com/sQVe/tau/commit/60898503b9283c930f134d397a2fd1caf11262a5) Thanks
  [@sQVe](https://github.com/sQVe)! - `handover start` creates a new space with Pi in its first and
  only tab. In an existing space it opens a new tab and leaves every existing pane alone.

- [#705](https://github.com/sQVe/tau/pull/705)
  [`4b96732`](https://github.com/sQVe/tau/commit/4b967320e46159ab71c17c1cb6a77154a14200ef) Thanks
  [@sQVe](https://github.com/sQVe)! - `start-slice` step 7 names one probe per missing dependency
  and says a probe that reports a skip is not a pass. A slice that changes a tool or read path the
  manager uses now plans its QA walk in a manager session that loaded the branch, with one recorded
  item and one `Target: none` item, and keeps a public-interface criterion open while only an
  internal adapter ran.

- [#750](https://github.com/sQVe/tau/pull/750)
  [`579dbe3`](https://github.com/sQVe/tau/commit/579dbe327501337068b841c02ceac28eef380dcb) Thanks
  [@sQVe](https://github.com/sQVe)! - Add a workflow rule to read a system's own configuration or
  run record before reporting an integration or workflow as missing or disabled, and to report
  `unknown` when that source cannot be read.

- [#822](https://github.com/sQVe/tau/pull/822)
  [`c8a901c`](https://github.com/sQVe/tau/commit/c8a901cb3d564c8c6a913a3fb32587421d27a25d) Thanks
  [@sQVe](https://github.com/sQVe)! - Take the SIGTERM grace of a stopped check or verification
  command from the caller, and let the process-group tests bound it. A command that ignores SIGTERM
  now escalates to SIGKILL inside a wait the caller chooses, instead of running into the test
  budget. The real Vitest runs in the focused runner test get a budget for one process start.

- [#810](https://github.com/sQVe/tau/pull/810)
  [`59e2967`](https://github.com/sQVe/tau/commit/59e2967619a686e91772cb9dceeccab49aee726b) Thanks
  [@sQVe](https://github.com/sQVe)! - Style each plan step by its status and show the completed
  count in the plan header.

- [#693](https://github.com/sQVe/tau/pull/693)
  [`b9aadaa`](https://github.com/sQVe/tau/commit/b9aadaa2a8d4b0912e0624bb5130328727559664) Thanks
  [@sQVe](https://github.com/sQVe)! - The improvement sweep now reads session transcripts it has not
  seen before it retries unresolved ones. A transcript that never resolves no longer uses the sweep
  budget ahead of new transcripts, so new tasks are still discovered.

- [#788](https://github.com/sQVe/tau/pull/788)
  [`1ef167b`](https://github.com/sQVe/tau/commit/1ef167be90a7fbf5ee413c8213625fc876f1587f) Thanks
  [@sQVe](https://github.com/sQVe)! - Add a rule to step 1 of the `tdd` skill: pick the fixture so
  the test also fails for the nearest false substitute, and name that substitute in the test or in
  the step 6 report.

- [#708](https://github.com/sQVe/tau/pull/708)
  [`61f38c1`](https://github.com/sQVe/tau/commit/61f38c1229cd32e6120cfab8ec51513446ccf615) Thanks
  [@sQVe](https://github.com/sQVe)! - Test runs remove their temporary folders even when the process
  exits or receives a signal, and scratch Git repositories and shared cargo directories register the
  same cleanup. Saved bash and codemode output, Pi session event logs, and smoke-run scratch
  repositories now remove folders older than a day when the next folder with the same prefix is
  saved.

- [#720](https://github.com/sQVe/tau/pull/720)
  [`cc2cdde`](https://github.com/sQVe/tau/commit/cc2cddeb032a4dd980d0902a40451adeec94e89e) Thanks
  [@sQVe](https://github.com/sQVe)! - Verification runs are stored under the shared repository root,
  so `pr evidence` can read a run made in a linked worktree. Configuration, command working
  directories, and tree identity stay on the checkout, and the launching checkout stops its own run.
  Register and stop refuse a symlinked `.tau` or `.tau/verification` folder before they write.

- [#712](https://github.com/sQVe/tau/pull/712)
  [`fbcd85b`](https://github.com/sQVe/tau/commit/fbcd85b806ba298f0c77c0aeb6d7ca952fa9c125) Thanks
  [@sQVe](https://github.com/sQVe)! - Add a workflow rule to read a loaded tool's current schema or
  help before claiming what it can do, and to check the effect a call produced, such as a started
  process's argv or model name.

- [#733](https://github.com/sQVe/tau/pull/733)
  [`9943277`](https://github.com/sQVe/tau/commit/99432770bf7180c13cdafb8a1187b3d5deab6814) Thanks
  [@sQVe](https://github.com/sQVe)! - Give each worker launch and follow-up a scratch folder outside
  `/tmp`, set as `TMPDIR`, `TMP`, and `TEMP`. A failed or cancelled launch removes its folder.
  Remove the scratch folders of ended workers and package snapshots that no running worker has used
  for 24 hours. Each worker scan and each launch runs the sweep.

- [#732](https://github.com/sQVe/tau/pull/732)
  [`b882bb1`](https://github.com/sQVe/tau/commit/b882bb168717c504c90f65a1883d436cabd7af04) Thanks
  [@sQVe](https://github.com/sQVe)! - Editing workers open in the `-workers` tab of the manager's
  tab, like other workers. `draft_review` opens tuicr in the `-review` tab of the caller's tab. The
  lead's tab holds only the architect and the lead.

- [#739](https://github.com/sQVe/tau/pull/739)
  [`be19f8a`](https://github.com/sQVe/tau/commit/be19f8a3bf82b0d00c3a546441f57e212ea0891f) Thanks
  [@sQVe](https://github.com/sQVe)! - Write the user's own Linear tickets, title and body edits, and
  slice plans without an approval dialog.

## 1.2.0

### Minor Changes

- [#690](https://github.com/sQVe/tau/pull/690)
  [`e27a01f`](https://github.com/sQVe/tau/commit/e27a01f67e40f67661fb5895bcdccee29bde6758) Thanks
  [@sQVe](https://github.com/sQVe)! - The retrospective skill gains a deep mode that reviews one
  task with three lens workers on mixed model families and one synthesizer worker.

- [#686](https://github.com/sQVe/tau/pull/686)
  [`7d5e471`](https://github.com/sQVe/tau/commit/7d5e471ef52c09a0b00d8d0f24224c1bd34e8cb8) Thanks
  [@sQVe](https://github.com/sQVe)! - The retrospective skill now runs a fast review of one task's
  saved logs and proposes routed fixes for approval. The `improvement` tool's `task` action returns
  a merged task's transcript paths, coverage, and project root.

- [#668](https://github.com/sQVe/tau/pull/668)
  [`647fde2`](https://github.com/sQVe/tau/commit/647fde28a15fd3239dad7e172ecf53c002280577) Thanks
  [@sQVe](https://github.com/sQVe)! - Write fully specified agent tickets when a slice starts. The
  manager decides signatures, data shapes, error cases, and the helper to copy before drafting, and
  writes them into each ticket. Each part that still needs judgment gets its own earlier ticket.
  Scouts also report design choices a ticket leaves open. The agent-ticket template replaces
  `## First test` with `## Test cases`, a list of named tests with input and expected result.

- [#684](https://github.com/sQVe/tau/pull/684)
  [`dee4c3e`](https://github.com/sQVe/tau/commit/dee4c3e72425c481c19022c86071000275e3d53e) Thanks
  [@sQVe](https://github.com/sQVe)! - MergeWatch now names the review signals a merged task raised
  and offers a review of that task.

- [#656](https://github.com/sQVe/tau/pull/656)
  [`24e14d6`](https://github.com/sQVe/tau/commit/24e14d6e43fa98deb1de290040cfe7a51fc9846e) Thanks
  [@sQVe](https://github.com/sQVe)! - Carry planned journeys into slice tickets and assign each
  journey item to one agent ticket for its journey file, test, and QA guide index row. Keep only
  built steps in journey files and tests. The slice that delivers the last step depends on the
  earlier steps and checks that the whole journey passes.

- [#646](https://github.com/sQVe/tau/pull/646)
  [`5e9305f`](https://github.com/sQVe/tau/commit/5e9305f6c4b6ef6422d5cbfbb1510074c443e143) Thanks
  [@sQVe](https://github.com/sQVe)! - Name the repository's QA guide in every `qa` worker brief. A
  `qa` launch adds `QA guide: read .pi/qa.md` when the worktree has that file, and says there is no
  QA guide when it does not. The line also appears when the repository has no `qa.repositories`
  entry. The manager reads the guide and assigns the sections that a change needs.

- [#652](https://github.com/sQVe/tau/pull/652)
  [`1da6f18`](https://github.com/sQVe/tau/commit/1da6f188e65ac6d71cdb76921b717004ea920a14) Thanks
  [@sQVe](https://github.com/sQVe)! - Add a QA guide template and make the manager and the `qa`
  worker follow its parts. With a guide, the manager does the steps under "The manager starts" for
  the assigned sections, puts the lines the guide asks for in the brief, and stops what it started
  when every worker that uses it has reported, or when the launch fails. It launches no `qa` worker
  when only "Not testable" applies. The `qa` worker runs a section's "Reach it" proof first and asks
  the parent when it fails.

- [#653](https://github.com/sQVe/tau/pull/653)
  [`e051f8e`](https://github.com/sQVe/tau/commit/e051f8e122d98e46f66c65abe4e1390343804fbe) Thanks
  [@sQVe](https://github.com/sQVe)! - Add an optional journey index to the QA guide template, with
  separate journey files for repeatable user flows. The manager assigns journeys that the change
  touches. The `qa` worker reads each assigned file, walks its steps in order, and compares visible
  results and the end state.

- [#676](https://github.com/sQVe/tau/pull/676)
  [`4460bc2`](https://github.com/sQVe/tau/commit/4460bc23e19c05b0f3f9da4fd9fc1508b4b350b2) Thanks
  [@sQVe](https://github.com/sQVe)! - Add the `verification_record` tool. It saves one hand-driven
  item result in a verification run and refuses an incomplete or out-of-place result without
  writing.

- [#669](https://github.com/sQVe/tau/pull/669)
  [`5c40873`](https://github.com/sQVe/tau/commit/5c40873ad65a244c420edebdade699cf11adacc2) Thanks
  [@sQVe](https://github.com/sQVe)! - Add the manager `improvement` tool. Its `record` action saves
  a user correction as a `correction` event in the project root's `.tau/improvement/`. The workflow
  instructions tell the manager to fix a correction, record it, and propose a rule or check. List
  required-for skills under one lead line to keep the manager prompt within its ceiling.

- [#658](https://github.com/sQVe/tau/pull/658)
  [`c295f79`](https://github.com/sQVe/tau/commit/c295f79d6cdd5f7ad3fc2b674094dd1b185328da) Thanks
  [@sQVe](https://github.com/sQVe)! - Let `pr` `evidence` select the saved review chain and return
  its coverage. It no longer takes `chain`; use `review` to choose a chain when several candidates
  match. The `pr` and `finish-slice` skills use the returned chain instead of selecting and building
  one themselves.

### Patch Changes

- [#674](https://github.com/sQVe/tau/pull/674)
  [`89a860a`](https://github.com/sQVe/tau/commit/89a860a81c1e4152a807ca5c6ceec58800ddf412) Thanks
  [@sQVe](https://github.com/sQVe)! - The nextest runner now supports `run_tests` scope `affected`.
  It runs every test in the test binaries that compile any of the given files.

- [#661](https://github.com/sQVe/tau/pull/661)
  [`50b3584`](https://github.com/sQVe/tau/commit/50b35841b18f8b11fbafd6d566affac5c7bc401a) Thanks
  [@sQVe](https://github.com/sQVe)! - Run slice QA before the acceptance audit. Refresh affected
  audit rows after PR checks and use their current evidence for the draft suggestion and preview.

- [#670](https://github.com/sQVe/tau/pull/670)
  [`eeda0bb`](https://github.com/sQVe/tau/commit/eeda0bb8f8f2c4ac8d2cf53826d2fbec7bd682eb) Thanks
  [@sQVe](https://github.com/sQVe)! - The improvement module reads a Pi transcript into its tool
  calls, extracts task facts from them, and maps each merged PR to its task with a coverage status.
  A tool call with an unknown shape becomes missing evidence and makes its count unknown, not zero.
  So does a call without a result. Review signals decide from those facts whether a task had many
  review rounds, PR feedback rounds, full check failures, or a revert, and report unknown when a
  needed fact is missing. `pnpm session-health` now reads transcripts through the same parser and
  prints the same report.

- [#664](https://github.com/sQVe/tau/pull/664)
  [`efdd71f`](https://github.com/sQVe/tau/commit/efdd71f1a89113c4ed93645be83ae74205b68a6e) Thanks
  [@sQVe](https://github.com/sQVe)! - Shorten the code_review, pr, pr_feedback, stack, draft_review,
  and slice tool descriptions. Reduce the measured manager prompt from 58,445 to 49,705 characters.
  No tool or behavior changed.

- [#650](https://github.com/sQVe/tau/pull/650)
  [`140d77c`](https://github.com/sQVe/tau/commit/140d77ca48430ad7779f21c705f38e84d1e7ce4e) Thanks
  [@sQVe](https://github.com/sQVe)! - The `Merge when green` snippet now tells the session to report
  the merge result and then close its space. The space stays open when the PR did not merge.

- [#662](https://github.com/sQVe/tau/pull/662)
  [`b6da958`](https://github.com/sQVe/tau/commit/b6da958f93631beeee33ec0955348b4719fa5f35) Thanks
  [@sQVe](https://github.com/sQVe)! - Name reviews "first" or "fix" in skills. Define section,
  recipe, and journey in the QA guide template.

- [#672](https://github.com/sQVe/tau/pull/672)
  [`800b359`](https://github.com/sQVe/tau/commit/800b35935a0f397c01c77d1ae0099c3a91268ec5) Thanks
  [@sQVe](https://github.com/sQVe)! - Show at most one ended or deadline notice per worker, and
  never after its report.

- [#666](https://github.com/sQVe/tau/pull/666)
  [`9e3a15e`](https://github.com/sQVe/tau/commit/9e3a15e68d5ac9631307420fa5220bc3450a7980) Thanks
  [@sQVe](https://github.com/sQVe)! - Spaces and tabs that agents open now stay in the background.
  The `handover` tool's `start` action and the worktree skill pass `focus: false` to Herdr, so the
  user keeps the shown space, the selected tab, and keyboard focus. This needs Herdr 0.1.16 or
  later.

- [#659](https://github.com/sQVe/tau/pull/659)
  [`d8ae5f1`](https://github.com/sQVe/tau/commit/d8ae5f136434bebab02275f2c8c18b3c587439e8) Thanks
  [@sQVe](https://github.com/sQVe)! - Add `pnpm pi-session`, which runs one headless Pi session that
  loads a Tau checkout, sends one prompt, waits for the workers it launched, and saves the event
  log. The finish-slice skill now tells the manager to run each manual check itself and never hand
  it to the user.

- [#667](https://github.com/sQVe/tau/pull/667)
  [`57e53e0`](https://github.com/sQVe/tau/commit/57e53e0668fb2b49f67db7af77f454320c7b79c8) Thanks
  [@sQVe](https://github.com/sQVe)! - Move session log readers into the shared improvement module
  without changing report output.

- [#675](https://github.com/sQVe/tau/pull/675)
  [`bcdf5b3`](https://github.com/sQVe/tau/commit/bcdf5b35fe431084e3d28132a63d3d3e70fde836) Thanks
  [@sQVe](https://github.com/sQVe)! - pr evidence reports saved verification results and their
  freshness. finish-slice and pr cite fresh verification results and treat stale ones as not run.

- [#679](https://github.com/sQVe/tau/pull/679)
  [`f1524cf`](https://github.com/sQVe/tau/commit/f1524cff6e8e4ec95e606918cdf4815a2b282832) Thanks
  [@sQVe](https://github.com/sQVe)! - The coding instructions now say when a module gets a property
  test. The `tdd` and `fix-bug` skills apply the rule, and a PR states in one line why examples are
  enough when a trigger holds without a property test.

- [#681](https://github.com/sQVe/tau/pull/681)
  [`1c4a8e8`](https://github.com/sQVe/tau/commit/1c4a8e893a4dc53de34a1aea60998bf1b575df46) Thanks
  [@sQVe](https://github.com/sQVe)! - Assign feature files in the QA brief and register their items
  on a verification run. The manager launches each section's target, names the run in the brief, and
  stops it after the workers report.

- [#660](https://github.com/sQVe/tau/pull/660)
  [`d030195`](https://github.com/sQVe/tau/commit/d030195a9422b3580c14d56ad569c3309744897e) Thanks
  [@sQVe](https://github.com/sQVe)! - Change two parts of the QA guide template so a reader can
  follow them. Under "The manager starts", the template now shows one bullet per section with three
  labeled lines, Start, Check that it is up, and Stop, instead of a table. Under "Choose sections",
  the list of changes that need no `qa` launch now has its own lead-in line, "No launch, and unclear
  impact:".

- [#655](https://github.com/sQVe/tau/pull/655)
  [`0c44369`](https://github.com/sQVe/tau/commit/0c4436905ff596de8d00951a014c9364232a22ab) Thanks
  [@sQVe](https://github.com/sQVe)! - Report a result for every QA journey step and the end state:
  as written, differs, skipped, or blocked. Never report a journey as passed when a step did not
  run. Aim for at most eight journeys per product, without requiring a minimum.

- [#669](https://github.com/sQVe/tau/pull/669)
  [`5c40873`](https://github.com/sQVe/tau/commit/5c40873ad65a244c420edebdade699cf11adacc2) Thanks
  [@sQVe](https://github.com/sQVe)! - Add the version 1 improvement event record. Events are saved
  one file per event in `<project root>/.tau/improvement/`. A damaged event file stops the read with
  an error naming it, and an event in a newer format is skipped with a notice to restart the
  session.

- [#665](https://github.com/sQVe/tau/pull/665)
  [`ae74f52`](https://github.com/sQVe/tau/commit/ae74f52d961c8fe8c968da16e414e5992d8b4da8) Thanks
  [@sQVe](https://github.com/sQVe)! - Give five copied helpers one owner each, so `piExec`,
  `toError`, `bulletList`, `textField`, and the full-check waiting notice each have one definition.
  No tool or behavior changed.

- [#654](https://github.com/sQVe/tau/pull/654)
  [`19a0aef`](https://github.com/sQVe/tau/commit/19a0aefa53ab8bc0f6d52dee7a2417a4ac92a1ac) Thanks
  [@sQVe](https://github.com/sQVe)! - Share QA launch and reuse rules across manager guidance and
  pull requests, and keep review timing and fix round rules in one place.

- [#688](https://github.com/sQVe/tau/pull/688)
  [`5061852`](https://github.com/sQVe/tau/commit/5061852425afeecaaaac5bb270dbbbbe55388138) Thanks
  [@sQVe](https://github.com/sQVe)! - The footer now shows extension statuses on a second line. The
  improvement status appears there: merged tasks to review, `correct due`, and `sweep incomplete`
  after a failed sweep. It refreshes at session start, after the sweep, and after a correction is
  recorded. The `improvement` tool has a new `status` action that returns the same facts with
  coverage counts.

- [#685](https://github.com/sQVe/tau/pull/685)
  [`7d54352`](https://github.com/sQVe/tau/commit/7d543525b254dbd14f3fd96794538387170c51c9) Thanks
  [@sQVe](https://github.com/sQVe)! - Each manager session start now sweeps new Pi transcripts and
  merged pull requests in the background, with a 20-second budget and no model. It saves a `merge`
  event per merged pull request, and a `facts` event once a transcript maps to the pull request's
  task, in each project root. A byte cursor per transcript in `tau/improvement/index.json` under the
  agent directory lets later sweeps read only new bytes. A worker session runs no sweep.

- [#677](https://github.com/sQVe/tau/pull/677)
  [`13707f2`](https://github.com/sQVe/tau/commit/13707f2315ead060dbd7930ba90fcd8ae95fd7cb) Thanks
  [@sQVe](https://github.com/sQVe)! - The workflow instructions now tell agents to open herdr-app
  panes beside their own pane. An agent passes its own pane to `pane.split`, starts the terminal in
  a folder with `env -C`, and checks the new terminal's space and folder with `hc get` before it
  reports where it runs.

- [#673](https://github.com/sQVe/tau/pull/673)
  [`6896812`](https://github.com/sQVe/tau/commit/6896812061acf4d10cec2a1b19a70c8bd8f04116) Thanks
  [@sQVe](https://github.com/sQVe)! - Add the verification record readers. They read run and item
  records and report each as valid, missing, or malformed.

- [#671](https://github.com/sQVe/tau/pull/671)
  [`c646389`](https://github.com/sQVe/tau/commit/c646389fc2c940ebe0b80fc22b501e9fb3aa97f8) Thanks
  [@sQVe](https://github.com/sQVe)! - Read `verification.targets` from the trusted repository file
  `.pi/tau.json`.

- [#678](https://github.com/sQVe/tau/pull/678)
  [`2cf8c4e`](https://github.com/sQVe/tau/commit/2cf8c4e91754ccb44c1754f6af1d1735a866b45c) Thanks
  [@sQVe](https://github.com/sQVe)! - Add the manager `verification` tool to launch, register items
  on, and stop a verification run. It refuses to write a run record that the reader would call
  malformed.

## 1.1.0

### Minor Changes

- [#639](https://github.com/sQVe/tau/pull/639)
  [`0a6c3e9`](https://github.com/sQVe/tau/commit/0a6c3e9807b8332711c03a81a3588219a9e2ae61) Thanks
  [@sQVe](https://github.com/sQVe)! - New `/benchmark-checklist` skill checks the evidence before
  you measure performance or report a speedup, regression, or comparison. It asks for the claim and
  the timed region first, a correctness and sensitivity check, and interleaved runs reported as
  median and spread. Workers load it.

  Code reviews now report a comparative speed claim without its timed region, run count, and spread
  as a finding.

- [#490](https://github.com/sQVe/tau/pull/490)
  [`cff8932`](https://github.com/sQVe/tau/commit/cff8932a584eeb43195993e7fd7dcf8c083e7701) Thanks
  [@sQVe](https://github.com/sQVe)! - Add a bundled `checker` profile. Deep `code-review` and
  `code-quality` launch their checker with it, so `profiles.checker.model` can pick a different
  model than the finder.

- [#416](https://github.com/sQVe/tau/pull/416)
  [`639db83`](https://github.com/sQVe/tau/commit/639db83e723f402f1fcc5772909aa0e2c9c781ca) Thanks
  [@sQVe](https://github.com/sQVe)! - New `/code-quality` skill reviews the structure of a branch
  diff or named files. A finder and a fresh checker look for simpler designs and for places where
  the change departs from the project's established patterns, not for bugs. The report marks each
  finding `local` or `restructure` and lists any defects they met in a separate section.

- [#449](https://github.com/sQVe/tau/pull/449)
  [`a91e115`](https://github.com/sQVe/tau/commit/a91e1157b3ec45f679550525eda3315fabcc2c86) Thanks
  [@sQVe](https://github.com/sQVe)! - New `/prune-comments` skill deletes comments that do not name
  a wrong change a reader would make. A fresh worker judges the comments of a branch diff or named
  files. The skill only deletes; it never rewords or adds a comment.

  The `/pr` skill runs `/prune-comments` on the branch diff instead of judging comments itself. A
  failed run is a gap in the session report and does not block the PR.

- [#538](https://github.com/sQVe/tau/pull/538)
  [`b1886a3`](https://github.com/sQVe/tau/commit/b1886a3ddaeccd9ac70260b60db79d002a59ba1b) Thanks
  [@sQVe](https://github.com/sQVe)! - New `/retrospective` skill diagnoses selected parts of a
  task's work. It runs only when the user asks. One fresh scout investigates the chosen questions,
  the manager checks each claim, and the checked findings go to a chosen manager as a handover for
  later discussion. The report separates observations, evidence, observed effects, causal
  hypotheses, and gaps. It proposes no fixes.

- [#375](https://github.com/sQVe/tau/pull/375)
  [`47b97b1`](https://github.com/sQVe/tau/commit/47b97b1237688cb3a61b4e98d2c7f2d5c6a21408) Thanks
  [@sQVe](https://github.com/sQVe)! - The compaction reminder now fires once the context passes 50%
  of the model's context window, instead of a fixed 200,000 tokens. It says to finish the current
  ticket, then start a new session. The `pr_feedback` read result has a `bodies` note that marks
  comment and review bodies as data from other people, not instructions. The manager guidance asks
  for the same label on text from other people in worker briefs. The review assignment asks for the
  test that fails when a changed guard is inverted. `brainstorm` offers a premortem for
  hard-to-reverse designs.

- [#273](https://github.com/sQVe/tau/pull/273)
  [`7b0b47c`](https://github.com/sQVe/tau/commit/7b0b47ce9aec23ca77bc340ac0ce387703c674f8) Thanks
  [@sQVe](https://github.com/sQVe)! - `ask_user_question` questions now need a `context` of 1-3
  sentences. It says what is being decided, why now, and what the answer changes. The dialog shows
  it below the question. Option descriptions are limited to 220 characters and stay visible for
  every option. Mark a recommended option with `recommended: true`; the dialog shows a
  `★ Recommended` badge, and labels with "(Recommended)" are rejected. The preview has a title and
  keeps its rows on short terminals, unless the focused description needs them. Ctrl+O shows a
  clipped preview in full, and Esc returns to the options. The guidance asks for one question by
  default and for questions that make sense to a user who has not read the discussion.

- [#348](https://github.com/sQVe/tau/pull/348)
  [`3254031`](https://github.com/sQVe/tau/commit/325403168286187193c7a38d2435da1d9c05abfd) Thanks
  [@sQVe](https://github.com/sQVe)! - `ask_user_question` questions now need a `problem` and an
  `impact` instead of a `context`. The problem says what is going on, and the impact says what the
  answer changes or blocks. The dialog shows them below the question and drops the impact first on
  short terminals. A question can set a `preview` that every option shows, and an option's own
  preview replaces it while that option is focused. The recommended option no longer has to come
  first: options keep a stable order, and the dialog opens on the recommended one. The `pr` skill
  asks the publish question with the same four options in the same order every time.

- [#347](https://github.com/sQVe/tau/pull/347)
  [`863838f`](https://github.com/sQVe/tau/commit/863838fcf21d1ded0b6b9dd6603a326c484170fa) Thanks
  [@sQVe](https://github.com/sQVe)! - The `ask_user_question` dialog now shows a line for each
  worker that reports, asks, or stops while it is open. While a notice waits, a "Handle the notice
  from <worker> first" row below the options closes the dialog with a deferred result. That result
  is not an answer and approves nothing. The manager handles the notice, then asks the same
  questions again, and the dialog restores your selections and typed text. Esc still declines.

- [#344](https://github.com/sQVe/tau/pull/344)
  [`8208a57`](https://github.com/sQVe/tau/commit/8208a572bdcf968f1a4395b7297625bd3eb1abad) Thanks
  [@sQVe](https://github.com/sQVe)! - A code review after fixes now covers only the fix, the callers
  of the changed code, and the findings it closes. The `code_review` tool saves a snapshot of the
  reviewed files with each capture, and a new `fix` target diffs the current files against that
  snapshot. It returns the fix paths, and returns `scope: "wholeTarget"` when the fix touches files
  its findings do not name. The code-review skill then reviews the whole target again, as it does
  when you ask for a full review. Saved captures move to version 2; a fix review refuses a version 1
  capture. The manager sends all in-scope findings back to the worker in one batch.

- [#329](https://github.com/sQVe/tau/pull/329)
  [`a7f1817`](https://github.com/sQVe/tau/commit/a7f1817ec19e85384ca78a3ec829ee67ad2b21d7) Thanks
  [@sQVe](https://github.com/sQVe)! - New `brainstorm` skill. It turns an unclear request into an
  agreed design through research and rounds of questions, saves the design to `design.md` in
  `.tau/slices/<slug>` after each round, and ends by running the `slice` skill.

- [#332](https://github.com/sQVe/tau/pull/332)
  [`67464d2`](https://github.com/sQVe/tau/commit/67464d265b01b75c4a1a6237ebf658ff4cb9a4e6) Thanks
  [@sQVe](https://github.com/sQVe)! - Agents can now cancel a Linear ticket after you approve a
  preview that shows the cancellation. The tracker skill uses the team's state of type `canceled`.
  It refuses a completed ticket and a ticket whose pull request merged. After a plan run, the slice
  skill asks which dropped slices to cancel, instead of telling you to cancel them by hand. The
  `slice` tool's `dropped` list leaves out slices that are already canceled.

- [#423](https://github.com/sQVe/tau/pull/423)
  [`fd58902`](https://github.com/sQVe/tau/commit/fd589029107ec7d868422c55b1f4fcdd10304aed) Thanks
  [@sQVe](https://github.com/sQVe)! - `/code-quality` can review the whole repository as an ordered
  list of parts that you approve. Each part gets a finder and a fresh checker, and both read a
  shared brief and the checked reports of earlier parts, so a later part can correct an earlier one.
  The run writes one report grouped by part. The code-review and code-quality skills now share their
  capture, evidence, and worker steps.

- [#271](https://github.com/sQVe/tau/pull/271)
  [`9e09256`](https://github.com/sQVe/tau/commit/9e09256529eed44f971dbbd6b708d46f010cee24) Thanks
  [@sQVe](https://github.com/sQVe)! - `code-review` captures its input and checks freshness through
  a new `code_review` tool instead of shell blocks. The tool creates the review directory, captures
  the target with its hash, and reports the review as fresh, stale, or unknown. It lists binary,
  excluded, and unmatched files, unreadable files and directories, and submodules, as gaps, and
  never writes to the Git index or object store. The review input, the reviewer and checker
  assignments, and the report shape are now templates next to the skill. Tau now refuses to write
  through a hard-linked `.tau/.gitignore`.

- [#280](https://github.com/sQVe/tau/pull/280)
  [`a9bad16`](https://github.com/sQVe/tau/commit/a9bad165ca8ab78f5b968f1dd5fceae6563256c1) Thanks
  [@sQVe](https://github.com/sQVe)! - `code-review` gathers its evidence with one read-only
  `codemode` script after the capture. The script calls `code_review` with `evidence`, adds bounded
  rule excerpts, and the manager saves the result as `evidence.md` in the review directory.
  Reviewers read it with the full `input.md`. They and the checker cite only source, lines, and
  results that the capture, the evidence, or their own script returned. The report lists every
  evidence gap with the capture gaps.

- [#280](https://github.com/sQVe/tau/pull/280)
  [`a9bad16`](https://github.com/sQVe/tau/commit/a9bad165ca8ab78f5b968f1dd5fceae6563256c1) Thanks
  [@sQVe](https://github.com/sQVe)! - `code_review` has a read-only `evidence` action. It returns
  the evidence for a saved capture as one JSON result: the pinned capture, its freshness, the
  changed paths, the bodies of related test files, the lines that import each changed module, and
  the rule and check paths that `input.md` names. A range or root commit target is read at its
  pinned commit, never from the working tree. Stale captures, evidence read from a capture that no
  longer matches the saved one, cut lists, bodies, and caller lines, unreadable files, test files
  that are symlinks, and missing named paths show up as gaps.

- [#316](https://github.com/sQVe/tau/pull/316)
  [`2f29e6f`](https://github.com/sQVe/tau/commit/2f29e6f9b16eb20c7f91eedd71a6b751a5f12735) Thanks
  [@sQVe](https://github.com/sQVe)! - The `commit` tool now accepts a `fixup` field with a target
  commit and kind `fixup`, `squash`, or `amend`. It checks all targets before staging and builds
  messages for autosquash rebases. The commit skill and bash guard describe this path for fixing
  older commits.

- [#314](https://github.com/sQVe/tau/pull/314)
  [`641e681`](https://github.com/sQVe/tau/commit/641e681a43f53e0751988b69b7e73b7e7b4dd3fe) Thanks
  [@sQVe](https://github.com/sQVe)! - Skills now create and keep stacks with `gh stack`. The stack
  skill has one stack check that `start-slice`, `update-branch`, and `pr` run before they create,
  rebase, or push a branch. A failed check stops the skill instead of counting as no stack.
  `start-slice` can start a slice on a blocker with an open PR, and `update-branch` never runs a
  plain `git rebase` on a stacked branch. The `pr` tool's `base` now wins over an open PR's base, so
  `pr` moves an existing PR onto its stack parent.

- [#412](https://github.com/sQVe/tau/pull/412)
  [`2496a62`](https://github.com/sQVe/tau/commit/2496a62f3ae70550431024f4688192c62150122c) Thanks
  [@sQVe](https://github.com/sQVe)! - The brainstorm, tracker, slice, and pr skills open tuicr
  beside each draft approval and collect the review after the answer, instead of offering a "Review
  in tuicr" option. Accept with only edits applies them and accepts. Accept with a comment, or
  Request changes, revises the draft and asks again. `draft_review` no longer has the blocking
  `review` action; use `open` and `collect`.

- [#544](https://github.com/sQVe/tau/pull/544)
  [`dc6632d`](https://github.com/sQVe/tau/commit/dc6632db74a47e9f747c6653230373ad1feb9a8d) Thanks
  [@sQVe](https://github.com/sQVe)! - `draft_review` now opens tuicr in a new tab of the manager's
  hc space, and `collect` waits for `hc` to report the tuicr terminal ended before reading comments.
  Review records move to format version 4 and save the hc address. Records from versions 1 to 3 are
  refused with a message that names the staging directory, keeps the tuicr comments, and asks for a
  new review.

- [#363](https://github.com/sQVe/tau/pull/363)
  [`923d115`](https://github.com/sQVe/tau/commit/923d1151256d1a1f3911f7731f68cfcaf9bf70de) Thanks
  [@sQVe](https://github.com/sQVe)! - The new `draft_review` tool shows drafts under `.tau/` to the
  user in tuicr. Its `open` action starts tuicr in a new tab of the manager's space without moving
  focus and returns at once. Its `collect` action ends tuicr and waits until it exits, then returns
  the user's line comments on those drafts and a diff of each draft the user edited. It writes the
  edits back unless the agent changed the file during the review, and deletes only the comments it
  returned. Without a manager terminal, `open` returns the tuicr command to run, and `collect`
  finishes the review.

- [#482](https://github.com/sQVe/tau/pull/482)
  [`3bc3c78`](https://github.com/sQVe/tau/commit/3bc3c7853ea0eca2c71ddd19eccf401e971d258e) Thanks
  [@sQVe](https://github.com/sQVe)! - Tau supports Linux and macOS only. `package.json` declares the
  limit in its `os` field, and the code paths that existed only for Windows are gone. Behavior on
  Linux and macOS is unchanged.

- [#564](https://github.com/sQVe/tau/pull/564)
  [`ec47a4d`](https://github.com/sQVe/tau/commit/ec47a4db4b6d8c0768e7b7ba840098f5c857b51e) Thanks
  [@sQVe](https://github.com/sQVe)! - The manager now enforces each worker's deadline. About 90
  seconds before it, the worker warns itself to call `subagent_report` now. At the deadline, the
  manager ends a worker that is still running and has not reported, and shows one "ended at its
  deadline" message. A missing or malformed assignment file ends its worker at once. A wrong
  `tau.deadline` label is shown as an error, and the assignment deadline still applies.

- [#338](https://github.com/sQVe/tau/pull/338)
  [`773c172`](https://github.com/sQVe/tau/commit/773c172c4b048170d29ec08580ba8aee5b060845) Thanks
  [@sQVe](https://github.com/sQVe)! - The `finish-slice` skill audits a finished slice against the
  acceptance items of the slice and its agent tickets. It writes `finish.md` and posts it as one
  comment on the slice ticket. A rerun updates that comment.

- [#331](https://github.com/sQVe/tau/pull/331)
  [`2b6e2ed`](https://github.com/sQVe/tau/commit/2b6e2edf0e207f3167b87ee35d3c754d6cac8536) Thanks
  [@sQVe](https://github.com/sQVe)! - Add the `fix-bug` skill. It fixes a defect at its root cause,
  test-first: reproduce with one command, diagnose with file and line evidence, add a failing
  regression test, fix, then rerun the reproduction and the full check. A scout reproduces and
  diagnoses, and a worker fixes. It stops for you only when the root cause is uncertain, no reliable
  reproduction exists, or the fix changes behavior beyond the bug. Every `worker` now loads the
  `tdd` skill. The handover skill says that a handover links to records and is not a record itself.

- [#372](https://github.com/sQVe/tau/pull/372)
  [`b290a07`](https://github.com/sQVe/tau/commit/b290a0700ab1f8adf378f019c9a556c1216a771f) Thanks
  [@sQVe](https://github.com/sQVe)! - The slice and start-slice skills now list each acceptance item
  in a draft that names no test, command, or manual observation with an expected result. The manager
  rewrites an item when the design or code says what to check, and lists the rest before it applies
  the plan or creates agent tickets. The list is advice only: it never stops `slice apply` or a
  worker launch.

- [#567](https://github.com/sQVe/tau/pull/567)
  [`5276d3d`](https://github.com/sQVe/tau/commit/5276d3d5998b14e9c78c70ab292fac824f85961d) Thanks
  [@sQVe](https://github.com/sQVe)! - Add `send` and `start` actions to the `handover` tool. `send`
  sends a prepared handover file to another terminal with `hc send` and reports `started`,
  `notStarted`, or `blocked`. `start` opens a Pi tab with the handover file as its task in a
  herdr-app space, or in a new space.

- [#322](https://github.com/sQVe/tau/pull/322)
  [`6c3cd33`](https://github.com/sQVe/tau/commit/6c3cd33c49e28e8c7b5b38bcd24706adbf70ebd3) Thanks
  [@sQVe](https://github.com/sQVe)! - Worker profiles in `tau.json` can set `routes`: a question and
  two labels, each with a criterion and a model. When a launch names no `model`, Tau asks the Jev
  classifier which label fits the brief, with a 5-second limit, and saves the model it would pick in
  the task record. The worker still runs on the profile model. A pick needs a confidence of 0.7; a
  low confidence, an error, a timeout, or a Jev model outside `allowedModels` records the profile
  model and the reason. Task records move to version 8; version 7 records stay readable.

  ```json
  "scout": {
    "model": "claude-bridge/claude-opus-5-5",
    "routes": {
      "question": "How wide is this scout brief?",
      "labels": {
        "narrow": { "criterion": "A lookup about known code.", "model": "claude-bridge/claude-haiku-5-5" },
        "wide": { "criterion": "An investigation across many files.", "model": "claude-bridge/claude-opus-5-5" }
      }
    }
  }
  ```

- [#351](https://github.com/sQVe/tau/pull/351)
  [`18cba3d`](https://github.com/sQVe/tau/commit/18cba3d42f2988707cd3de165c965baef6c8383d) Thanks
  [@sQVe](https://github.com/sQVe)! - Agents now make every Linear write on your own work without
  asking, and report each one with its link. They still ask before GitHub comments and replies to
  people, before Linear writes on a ticket someone else owns, and before cancelling a ticket.
  code-review asks before it posts its report on work or a ticket that is not yours. A handover can
  no longer add approval rules unless it quotes you. The tracker skill holds the one list of this
  rule, and a test keeps the other skills in line.

- [#374](https://github.com/sQVe/tau/pull/374)
  [`e969624`](https://github.com/sQVe/tau/commit/e969624342a10259a8231cbe51e25352d203191f) Thanks
  [@sQVe](https://github.com/sQVe)! - `code_review evidence` and `pr evidence` now return `markers`:
  added diff lines that hold `.skip(`, `.only(`, `.todo(`, `@ts-ignore`, `@ts-expect-error`,
  `eslint-disable`, or `oxlint-disable`. Markdown files are skipped. Reviewers see where a test may
  have been weakened; nothing blocks. Quoted Git file names that hold characters such as emoji now
  keep their exact name in review captures.

- [#625](https://github.com/sQVe/tau/pull/625)
  [`17616c2`](https://github.com/sQVe/tau/commit/17616c25258dd5318e3dd1fb74974fbd44f3da0f) Thanks
  [@sQVe](https://github.com/sQVe)! - `code_review evidence` and `pr evidence` now list each deleted
  test file in `markers` as `{path, marker: "deleted test"}` with its old path. A renamed test file
  gets no marker. Reviewers see when a change removes tests; nothing blocks.

- [#399](https://github.com/sQVe/tau/pull/399)
  [`a55e1fa`](https://github.com/sQVe/tau/commit/a55e1faca25782601d059f9e5fee7624fc1fb029) Thanks
  [@sQVe](https://github.com/sQVe)! - The `tdd` and `triage-findings` skills no longer tell agents
  to add `// Stryker disable` comments. When no test or simpler code applies, a surviving mutant is
  equivalent: the code stays as it is, and the report lists the mutant with its reason. `tdd` stops
  rerunning `mutation_check` once every remaining survivor is listed that way. The `pr` skill adds
  that reason to the survivor's line.

- [#397](https://github.com/sQVe/tau/pull/397)
  [`316c803`](https://github.com/sQVe/tau/commit/316c8035745068e9ce0b82c99ff854ff49a9033f) Thanks
  [@sQVe](https://github.com/sQVe)! - The `pr` skill lists surviving mutants on changed lines in the
  session report, not the pull request body, and publishes. Neither survivors nor a `mutation_check`
  error stops publication. The `tdd` skill still asks agents to handle each survivor before
  hand-off.

- [#620](https://github.com/sQVe/tau/pull/620)
  [`3c1c4be`](https://github.com/sQVe/tau/commit/3c1c4be2af754c336e5283c931c7413201be9948) Thanks
  [@sQVe](https://github.com/sQVe)! - `full_check` and `mutation_check` now lock one checkout by
  default, so checks in different worktrees of one repository run at the same time. Two checks in
  one checkout still run one at a time. Set `fullCheck.repositories.<owner/name>.lockScope` to
  `"repository"` in the user's `<agent directory>/tau.json` to keep one lock across all checkouts of
  that repository, such as when checks share Docker ports. The user file gives every worktree the
  same scope, whatever its branch. Without a matching entry or an `owner/name` origin, the tools use
  the checkout scope.

- [#333](https://github.com/sQVe/tau/pull/333)
  [`efff6bf`](https://github.com/sQVe/tau/commit/efff6bf3cbe77c5cb3647afe945c6737e6f0ce38) Thanks
  [@sQVe](https://github.com/sQVe)! - The manager prompt now tells the manager to launch independent
  workers, such as scouts and reviewers, in parallel. It starts a worker that needs another worker's
  result only after that worker reports.

- [#491](https://github.com/sQVe/tau/pull/491)
  [`2efa5f9`](https://github.com/sQVe/tau/commit/2efa5f925258f1a8713102466041e6d8d54a640a) Thanks
  [@sQVe](https://github.com/sQVe)! - After a bash call turns on auto-merge with
  `gh pr merge --auto`, Tau watches the pull request and starts a new turn when it merges, a
  required check fails or is cancelled, it closes without merging, or 2 hours pass without a merge.

- [#528](https://github.com/sQVe/tau/pull/528)
  [`57be8d5`](https://github.com/sQVe/tau/commit/57be8d596208bfbcf10e7a272c1941c7e13de26b) Thanks
  [@sQVe](https://github.com/sQVe)! - The full check command moves to the repository file. Set
  `fullCheck.argv` in `.pi/tau.json`, for example `{ "fullCheck": { "argv": ["pnpm", "check"] } }`.
  Tau reads it only in a trusted project. Remove the `fullCheck.repositories` entry from
  `~/.pi/agent/tau.json`: a `fullCheck` key in the user file now fails the `full_check` tool and
  names `.pi/tau.json`.

- [#405](https://github.com/sQVe/tau/pull/405)
  [`af4644c`](https://github.com/sQVe/tau/commit/af4644ce0b0ba8bcb24ad5ec5a3bac9a9cab18c5) Thanks
  [@sQVe](https://github.com/sQVe)! - The `TAU_SUBAGENT_CAP` environment variable is gone. Set
  `subagents.capacity` in `~/.pi/agent/tau.json` to limit live workers, for example
  `{ "subagents": { "capacity": 12 } }`. It takes an integer from 1 to 256, and only the user file
  may set it. The default is now 12 instead of 4.

- [#394](https://github.com/sQVe/tau/pull/394)
  [`8ddb443`](https://github.com/sQVe/tau/commit/8ddb443b813d8aec2ec93152f726df6c0136c7ef) Thanks
  [@sQVe](https://github.com/sQVe)! - The `tdd` and `pr` skills run `mutation_check` after the full
  check when the repository sets `mutation.argv` in `.pi/tau.json`. In `tdd`, agents handle each
  surviving mutant in order: a test that kills a real gap, then simpler code. `triage-findings` uses
  the same order. Workers that load `tdd` or `pr` get the `mutation_check` tool.

- [#390](https://github.com/sQVe/tau/pull/390)
  [`00d2e4c`](https://github.com/sQVe/tau/commit/00d2e4cef34510084b9384d0d2874f47bbf1240f) Thanks
  [@sQVe](https://github.com/sQVe)! - A `mutation_check` tool runs the mutation script named by
  `mutation.argv` in the repository's `.pi/tau.json`. It runs diff-scoped (`changed`) or whole-file
  (`audit`) mutation testing, shares the queue of `full_check`, and lists each surviving mutant with
  its file, line, mutator, and change. A pass is saved under `.tau/checks/mutation` and reused while
  the head, base, command, and uncommitted changes stay the same.

- [#617](https://github.com/sQVe/tau/pull/617)
  [`199550b`](https://github.com/sQVe/tau/commit/199550b2de26e73fa2d9f1e0a1666e21206d75d8) Thanks
  [@sQVe](https://github.com/sQVe)! - The `nextest` runner takes two new `tdd` keys.
  `cargoManifestPath` names the `Cargo.toml` to test, resolved from the Git checkout root, so
  `run_tests` can run a project in a subdirectory such as `backend/Cargo.toml`. Cargo runs from that
  manifest's directory, so it reads the project's `.cargo/config.toml`. When that project lies
  outside the session directory, `run_tests` accepts its test files, such as
  `../backend/src/lib.rs`, and fingerprints its source files. `cargoLocked: true` passes `--locked`
  to every Cargo command the runner runs, so an out-of-date `Cargo.lock` fails the run instead of
  being rewritten. Freshness also fingerprints the Cargo files beside the chosen manifest and each
  `Cargo.toml`, `Cargo.lock`, `.cargo/config`, and `.cargo/config.toml` above it, or above the
  session directory, up to the Git checkout root. A failed `cargo nextest list` now quotes Cargo's
  error.

- [#418](https://github.com/sQVe/tau/pull/418)
  [`37e62a8`](https://github.com/sQVe/tau/commit/37e62a8bd6abbef3accc7928d1edc3f9c0b5a36f) Thanks
  [@sQVe](https://github.com/sQVe)! - The `start-slice` skill asks once per slice, after the workers
  report, whether to run `/code-quality`. On yes it runs the structure review and its triage before
  `code-review`, which then reviews the whole slice.

- [#417](https://github.com/sQVe/tau/pull/417)
  [`2ecf5bc`](https://github.com/sQVe/tau/commit/2ecf5bcb404fe95ca851e23b8317fa2bdb02897c) Thanks
  [@sQVe](https://github.com/sQVe)! - `mutation_check` passes a run with survivors and lists them,
  covered survivors apart from mutants with no coverage, grouped by file and line. The `tdd` skill
  runs it once, allows one fix round of at most 3 behaviors, and lists what is left as open. The
  `pr` skill no longer runs it. The `Mutation` CI job passes on survivors and writes them to the job
  summary.

- [#591](https://github.com/sQVe/tau/pull/591)
  [`a08e1fd`](https://github.com/sQVe/tau/commit/a08e1fd5df1cb7e60f3993973ca827140e7b38c7) Thanks
  [@sQVe](https://github.com/sQVe)! - Workers get herdr placement labels by their role. An editing
  worker takes the manager's space and tab. Any other worker takes the manager's space and a
  `<tab>-workers` tab. The `visibility` parameter of `subagent` and `subagent_follow_up` is removed.

- [#634](https://github.com/sQVe/tau/pull/634)
  [`dddd135`](https://github.com/sQVe/tau/commit/dddd1353faf9fe8fc317930ffbcbc26d443b8893) Thanks
  [@sQVe](https://github.com/sQVe)! - The `stack` tool's new `link` action returns the exact
  `gh stack link` command for a pull request, or why it cannot link. The new `stack_branch` tool
  creates a stacked branch with local writes only. `pr` evidence now says whether a saved review is
  reusable, and why not.

- [#282](https://github.com/sQVe/tau/pull/282)
  [`3f16965`](https://github.com/sQVe/tau/commit/3f169654a9a9ae3e64de5cd79e75e4ceb088c0b4) Thanks
  [@sQVe](https://github.com/sQVe)! - `pr_feedback` gets a read-only `checks` action. It returns
  each check of a pull request with its name, workflow, bucket, state, and link. It takes the
  expected head and refuses when the pull request head differs before or after it reads the checks.
  For each failing or cancelled GitHub Actions job, it adds the end of the failed-step log. It
  returns a gap for each piece of evidence it could not read, such as a failed `gh` command, a link
  that is not a GitHub Actions job, or an empty log. A gap never counts as a passing check.

- [#269](https://github.com/sQVe/tau/pull/269)
  [`49415cc`](https://github.com/sQVe/tau/commit/49415cc8bb7eeb8ea8e9eddf8debad510486e95c) Thanks
  [@sQVe](https://github.com/sQVe)! - `pr-feedback` reads review threads and comments, and posts
  replies, through a new `pr_feedback` tool. The tool returns unresolved threads, review summaries,
  and conversation comments as data. It posts replies, resolves threads, and posts one PR comment
  from a reply file. It posts nothing when a person commented since the read, or when the PR head is
  not the one the round expects. Replies to a person post only after you confirm the exact text in
  Pi. When a round has a reply to a person, it posts nothing if you decline or there is no UI.
  Replies to bots post without a confirm. A retry posts only the missing writes.

- [#378](https://github.com/sQVe/tau/pull/378)
  [`735ec19`](https://github.com/sQVe/tau/commit/735ec19bdef5e97fecad4cdc4efe61872faf1786) Thanks
  [@sQVe](https://github.com/sQVe)! - The pr skill now offers both Publish as draft and Publish as
  ready at every publication, and marks the status its gap check suggests. Gaps suggest draft
  instead of forcing it. The Don't publish option is gone; closing the dialog publishes nothing. The
  finish-slice skill describes not-run audit items as suggesting draft.

- [#297](https://github.com/sQVe/tau/pull/297)
  [`33e07b0`](https://github.com/sQVe/tau/commit/33e07b0297766e832f9a43ab086df594f4ea529a) Thanks
  [@sQVe](https://github.com/sQVe)! - The `pr` skill gathers publication evidence and linked ticket
  intent in one bounded, read-only `codemode` script. It uses the returned review reuse status and
  matches saved check logs against HEAD, worktree status, and the branch diff before reading their
  results. Target questions, reviews, rebases, and publication approval stay outside the script.

- [#297](https://github.com/sQVe/tau/pull/297)
  [`33e07b0`](https://github.com/sQVe/tau/commit/33e07b0297766e832f9a43ab086df594f4ea529a) Thanks
  [@sQVe](https://github.com/sQVe)! - Add a `pr` evidence action that gathers the publication
  target, saved review reuse and freshness, and local check logs in one result. Report stale reviews
  and missing, malformed, or truncated evidence as gaps. Use only the newest log per check file
  name. Match its saved HEAD, status, and diff hashes; an identity mismatch prevents reuse but is
  not a gap. Use the read-only `checkHeader` action to generate matching log headers, including for
  large branch diffs. Header reads leave the Git index unchanged and ignore diff color, external
  helpers, and text conversion.

- [#285](https://github.com/sQVe/tau/pull/285)
  [`066ea15`](https://github.com/sQVe/tau/commit/066ea1547b1b938bf5dbbb92e935aea8bf01750a) Thanks
  [@sQVe](https://github.com/sQVe)! - `pr` resolves its target, reuses reviews, and checks the
  published pull request through a new `pr` tool instead of shell commands. `target` returns the
  host, head, base repository and branch, existing pull request, and merge base. `reuse` tells
  whether a saved code review still covers the branch by comparing its diff with the branch diff per
  path, so a rebase with the same content keeps the review. `verify` compares the published pull
  request with the approved title, body, base, draft status, and local HEAD. Review captures now use
  fixed `a/` and `b/` diff prefixes, so settings such as `diff.mnemonicPrefix` no longer change
  them.

- [#602](https://github.com/sQVe/tau/pull/602)
  [`6457924`](https://github.com/sQVe/tau/commit/645792427c08a237c1906331d4b364fbff5ba37e) Thanks
  [@sQVe](https://github.com/sQVe)! - Set a worker thinking level in the user tau.json.
  `profiles.<name>.thinking` overrides the profile file's `thinking:`, and a chosen route label's
  `thinking` overrides both.

- [#641](https://github.com/sQVe/tau/pull/641)
  [`20ed342`](https://github.com/sQVe/tau/commit/20ed34224d447fca5b4207c2052b3a2544018109) Thanks
  [@sQVe](https://github.com/sQVe)! - The `qa` worker follows a feature recipe the task links: it
  exercises each entry point, records each action and result, and shows a stored value through a
  second read-only view. It may compare base and head only through a second running instance the
  parent provides.

- [#358](https://github.com/sQVe/tau/pull/358)
  [`988e34e`](https://github.com/sQVe/tau/commit/988e34efeceff87be3339a2d819e997e08788261) Thanks
  [@sQVe](https://github.com/sQVe)! - `qa` workers read per-repository settings from
  `qa.repositories` in the user `tau.json`. When a launch has no `url`, Tau runs the entry's
  `urlCommand` in the worktree and checks the address it prints. The brief names the
  `testAccountCommand` the worker runs for the test account, and says whether the worker may create
  data in the dev database. The `pr` skill now runs QA before its preview for changes with
  user-visible behavior, and opens the PR as a draft when QA did not pass.

- [#419](https://github.com/sQVe/tau/pull/419)
  [`a859a7b`](https://github.com/sQVe/tau/commit/a859a7bba04a842bd8608fb60b5bb8132cdbb954) Thanks
  [@sQVe](https://github.com/sQVe)! - The ticket draft record `draft.json` is now version 2 and adds
  `qualityCommentId` beside `reviewCommentId`. Tau still reads a version 1 record, as version 2 with
  `qualityCommentId` null.

- [#343](https://github.com/sQVe/tau/pull/343)
  [`9e023bc`](https://github.com/sQVe/tau/commit/9e023bc8c2cb29af3c940611d54eebba09614452) Thanks
  [@sQVe](https://github.com/sQVe)! - New `full_check` tool. Set a repository's full-check command
  as `fullCheck.repositories.<owner/name>.argv` in `~/.pi/agent/tau.json`. Full checks on one
  machine then run one at a time across repositories, and a check that waits says so. A passing log
  is reused while the head, base, command, and uncommitted changes stay the same. Workers and the
  `tdd`, `fix-bug`, and `pr` skills use the tool when a command is set, and run the check as before
  otherwise.

- [#630](https://github.com/sQVe/tau/pull/630)
  [`5123e66`](https://github.com/sQVe/tau/commit/5123e66cb36486eeb70ae76f8afd60eb904e7e45) Thanks
  [@sQVe](https://github.com/sQVe)! - Add a read-only `pr_feedback` status action for a pull request
  or stack. It reports blockers and gaps and recommends the lowest PR that needs attention. Unknown
  merge states stay unknown. A blocked PR stays unknown unless an observed merge gate explains the
  block; optional pending checks, pending bot reviews, and draft status alone do not explain it.

- [#324](https://github.com/sQVe/tau/pull/324)
  [`59a7f2e`](https://github.com/sQVe/tau/commit/59a7f2e5f7368d8e517dbe2d2c3928cf41b4006f) Thanks
  [@sQVe](https://github.com/sQVe)! - Main sessions now refuse passive wait commands even when no
  worker is active. The refused commands are `while` or `until` loops that run `sleep`,
  `gh run watch`, `gh pr checks` with `--watch`, `aws logs tail` with `--follow` or `-f`, and
  `watch`. A `while` loop that reads input is allowed. The refusal tells the manager to check the
  state once, report it and what it waits for, and end its turn. Worker sessions are unchanged.

- [#468](https://github.com/sQVe/tau/pull/468)
  [`72b504d`](https://github.com/sQVe/tau/commit/72b504d4fee1c0e78f6b275f75a0e7d35186a674) Thanks
  [@sQVe](https://github.com/sQVe)! - A confident Jev pick now runs the worker on the routed model.
  A pick below the confidence cutoff, or a failed classification, runs on the profile model. The
  `canary` route setting is gone: Tau no longer reads it, so a route that still sets it gets the
  unknown-key warning and still loads. Task records move to version 13 and no longer save a canary
  flag. Version 12 and 11 records stay readable.

- [#283](https://github.com/sQVe/tau/pull/283)
  [`2bb33aa`](https://github.com/sQVe/tau/commit/2bb33aaa5fdca09f17a73cb448d2d410d2ee4a8b) Thanks
  [@sQVe](https://github.com/sQVe)! - Rename the `handoff` skill to `handover`. It now writes
  messages to `.tau/handovers` and no longer reads `.tau/handoffs`. Worker reports use the same
  word: the status row reads "Handover sections missing".

- [#336](https://github.com/sQVe/tau/pull/336)
  [`23a8720`](https://github.com/sQVe/tau/commit/23a8720017c4a4c94d4b257c924ddfd4b6d8a293) Thanks
  [@sQVe](https://github.com/sQVe)! - Editing worker launches and follow-ups now need acceptance
  criteria. Pass them as `acceptance`, one item per criterion, to `subagent` and
  `subagent_follow_up`. Tau refuses a launch with no criteria or a blank item before it starts a
  worker or calls a model. Scout, reviewer, qa, and browser launches need none. The worker's
  assignment and `subagent_status` show the criteria. Task records saved by earlier Tau versions are
  skipped; start a fresh task instead. The `start-slice` skill passes each agent ticket's acceptance
  items to the worker, and `code-review` checks each criterion against evidence.

- [#562](https://github.com/sQVe/tau/pull/562)
  [`15696ec`](https://github.com/sQVe/tau/commit/15696eca716c9c7b0bc95e983d16c48c6ae93496) Thanks
  [@sQVe](https://github.com/sQVe)! - Workers can ask their manager a question again with
  `subagent_question`. Tau saves the question in the worker's assignment file and sends the manager
  a short note. The manager sees each question once, with the worker's `hc` address. It answers with
  `hc send <address> "<answer>"`. Tau never forces a send, and a refused send is reported to the
  user.

- [#361](https://github.com/sQVe/tau/pull/361)
  [`2f9d684`](https://github.com/sQVe/tau/commit/2f9d684be04dfe79006aed16ca3a2ba92d701015) Thanks
  [@sQVe](https://github.com/sQVe)! - `pr` requests the review bots listed under
  `reviews.repositories` in the user `tau.json`, on new PRs and on updates, without asking. It skips
  a bot that already reviewed the head or was already asked after the head was pushed, which it
  reads from the head's check suites. The `pr` tool has a read-only `reviewBots` action that reports
  each bot as `request`, `reviewed`, or `requested`. With no config entry for the repository, `pr`
  requests no bot, and the fixed `@codex review` comment is gone. A change that the approved option
  or the user's answer already named exactly no longer needs a new preview.

- [#334](https://github.com/sQVe/tau/pull/334)
  [`2770d9b`](https://github.com/sQVe/tau/commit/2770d9bd565f32a7a575d687410273599e9d6e90) Thanks
  [@sQVe](https://github.com/sQVe)! - When a worker brief names a `.tau/slices/**/*.md` ticket file,
  the Jev route classifier now gets the file's text with the brief, capped at 12,000 characters. The
  path can be absolute or relative to the worker's directory, and it must stay inside `.tau/slices`.
  A brief without a path, or with a file that cannot be read, is classified on the brief alone as
  before. Reading the file counts inside the 5-second classifier limit. Task records move to version
  10 and save `ticketSent`, so shadow data can compare routes with and without the ticket text.
  Version 9, 8, and 7 records stay readable.

- [#467](https://github.com/sQVe/tau/pull/467)
  [`3cc813c`](https://github.com/sQVe/tau/commit/3cc813c6db787448e5769e1beeab2b7713371ecf) Thanks
  [@sQVe](https://github.com/sQVe)! - A route in `tau.json` can set `confidence`, the lowest Jev
  confidence from 0 to 1 that counts as a pick. Without it, the cutoff is 0.7. A value outside 0 to
  1, or not a number, turns routing off for that profile only. Task records move to version 12 and
  save the cutoff the pick used. Version 11 records stay readable.

- [#342](https://github.com/sQVe/tau/pull/342)
  [`20995fc`](https://github.com/sQVe/tau/commit/20995fc2a79ab087d80a235219402543b5af5761) Thanks
  [@sQVe](https://github.com/sQVe)! - `profiles.<name>.routes` in `tau.json` is now `route`, and it
  names its own classifier in `route.classifier` as a `provider/model-id`. Tau no longer picks a
  classifier model. The classifier must pass `allowedModels`, or classification is skipped and the
  worker runs on the profile model.

  To edit an existing profile, rename `routes` to `route` and add `classifier`. A profile that still
  sets `routes`, or a `route` without `classifier`, turns routing off with an error that names the
  field. The worker still launches on its `model`.

  ```json
  "scout": {
    "model": "claude-bridge/claude-opus-5-5",
    "route": {
      "classifier": "my-provider/my-classifier",
      "question": "How wide is this scout brief?",
      "labels": {
        "narrow": { "criterion": "A lookup about known code.", "model": "claude-bridge/claude-haiku-5-5" },
        "wide": { "criterion": "An investigation across many files.", "model": "claude-bridge/claude-opus-5-5" }
      }
    }
  }
  ```

- [#560](https://github.com/sQVe/tau/pull/560)
  [`cbded42`](https://github.com/sQVe/tau/commit/cbded424968a95f51a7a85ac9bf18156153a0ad5) Thanks
  [@sQVe](https://github.com/sQVe)! - Subagent workers now run as `hc` child terminals, so Tau needs
  `hc`. Start Tau inside an `hc` terminal. `subagent` refuses a launch outside one.

  Tau removed these tools: `subagent_status`, `subagent_cancel`, `subagent_reply`,
  `subagent_follow_up`, `subagent_question`, and `subagent_progress`. Remove calls to them from your
  prompts and skills. Until later changes add them back on `hc`, a manager cannot follow up, reply
  to, or cancel a worker, and a worker cannot ask a question.

  A worker's report reaches its manager as a short `hc` note with the path of its assignment file.
  The manager shows each report once. Earlier task records are not read.

- [#339](https://github.com/sQVe/tau/pull/339)
  [`93a007f`](https://github.com/sQVe/tau/commit/93a007fa5f88ae49dd2394fb87bc43f60b6fc68e) Thanks
  [@sQVe](https://github.com/sQVe)! - The tracker skill keeps each ticket draft and its Linear
  identifier in `.tau/tickets/<id>`, which the new `tracker_draft` tool prepares. A rerun updates
  the saved ticket after a preview of the changed fields, instead of creating a duplicate. The
  code-review skill posts its report, without asking, as one comment on the ticket under review, and
  a rerun updates that comment. A review with no ticket keeps only its local report.

- [#329](https://github.com/sQVe/tau/pull/329)
  [`a7f1817`](https://github.com/sQVe/tau/commit/a7f1817ec19e85384ca78a3ec829ee67ad2b21d7) Thanks
  [@sQVe](https://github.com/sQVe)! - Container tickets are short: a summary, the problem, one line
  per key decision, and the acceptance checks. Each slice ticket holds the design it follows in a
  `## Design` section. The `slice` skill reads the design from `design.md` in its draft directory
  while no container exists, and from Linear once one does.

- [#368](https://github.com/sQVe/tau/pull/368)
  [`efb40d6`](https://github.com/sQVe/tau/commit/efb40d6f65075d51a3fa89c6d6db293f0db954fc) Thanks
  [@sQVe](https://github.com/sQVe)! - The tracker, slice, brainstorm, and pr skills now offer
  "Review in tuicr" as the recommended choice before they write a ticket, apply a slice plan, stop
  in a brainstorm round, or publish a PR. Picking it opens the draft with the `draft_review` tool,
  applies your comments and edits, and asks again. A review never counts as approval. The slice
  skill saves a readable `plan.md` next to `plan.json`, and the pr skill saves the PR title and
  release notes next to `body.md` so they can be reviewed too.

- [#267](https://github.com/sQVe/tau/pull/267)
  [`b2e500a`](https://github.com/sQVe/tau/commit/b2e500a173ae047610f415015d9c7340cf43514a) Thanks
  [@sQVe](https://github.com/sQVe)! - `slice` writes to Linear through a new `slice` tool. The tool
  reads the draft and Linear, lists the exact writes, and applies them, then reports each one. A
  retry creates only the missing tickets, and merged slices are never changed. The slice draft is
  now `plan.json`. `docs/skill-authoring.md` holds the rules for writing such a tool.

- [#371](https://github.com/sQVe/tau/pull/371)
  [`4fe1078`](https://github.com/sQVe/tau/commit/4fe107810278cae81f9d01e2265293e520f18736) Thanks
  [@sQVe](https://github.com/sQVe)! - The start-slice skill now checks each new agent ticket with a
  fresh `scout` before the slice starts. The scout reads only the ticket and the files it names, and
  lists what it would ask before starting the work. The manager revises the ticket or proceeds, and
  the start report lists each scout's questions. The check never blocks the start.

- [#381](https://github.com/sQVe/tau/pull/381)
  [`82ee454`](https://github.com/sQVe/tau/commit/82ee4542c6ec69fe1ac44b0cc396d9320f432882) Thanks
  [@sQVe](https://github.com/sQVe)! - `start-slice` creates and updates its agent tickets with the
  new `start_slice` tool. Its `read` action plans the writes and reports problems. Its `apply`
  action makes them and records each identifier in `start.json` at once, so a retry after a partial
  failure does not create a ticket twice. `start.json` replaces `start.md`.

- [#616](https://github.com/sQVe/tau/pull/616)
  [`f8d4dbc`](https://github.com/sQVe/tau/commit/f8d4dbce15224d863e46c67de8aaa65092c3debb) Thanks
  [@sQVe](https://github.com/sQVe)! - Show only cost, context use, model, and thinking level in the
  statusbar. The footer no longer shows the directory, branch, or dirty mark, and no longer runs
  `git status`.

- [#366](https://github.com/sQVe/tau/pull/366)
  [`70d5603`](https://github.com/sQVe/tau/commit/70d56035799a0fec46eaf57cbc300a23bcfd8626) Thanks
  [@sQVe](https://github.com/sQVe)! - TDD freshness checks list their input files with one directory
  walk instead of `glob`. In measurements, `glob` took 0.1 to 1.8 seconds per fingerprint, and the
  walk takes tens of milliseconds. The walk follows every symlinked folder, so changes behind a link
  mark test results as stale. It also hashes `.pi/tau.json`.

  TDD config globs must use a supported subset: literal segments, `*`, `**`, `?`, comma brace
  groups, a leading `./`, and numeric ranges such as `{1..3}`. Loading a config with other syntax
  fails with an error that names the glob. Unsupported syntax includes escapes, bracket classes,
  letter or zero-padded ranges, and braces that expand to more than 1000 patterns.

- [#281](https://github.com/sQVe/tau/pull/281)
  [`f0c5fdd`](https://github.com/sQVe/tau/commit/f0c5fdd21987ccba5d518833ccc19c98ea581c59) Thanks
  [@sQVe](https://github.com/sQVe)! - `tracker` gathers duplicate candidates, parent routing, and
  label IDs with one read-only `codemode` script that calls the new `tracker_evidence` tool once per
  planned ticket. It offers reuse only for a candidate that fits, and it shows a failed search in
  the preview instead of reporting no duplicate.

  Tracker team keys in `tau.json` are read in upper case, so a lowercase key such as `me` finds the
  tickets of team `ME`.

- [#493](https://github.com/sQVe/tau/pull/493)
  [`21b8282`](https://github.com/sQVe/tau/commit/21b8282b92065fc13928076983fed99358f73484) Thanks
  [@sQVe](https://github.com/sQVe)! - Remove the prompt snippets `draft`, `edge-cases`, `evidence`,
  `interview`, `measure`, `minimal`, `no-changes`, `options`, `scope`, `simplify`, `standalone`,
  `tdd`, `visualize`, and `wait`. Add `babysit`, `merge-green`, `drive-it`, `discuss`, `demo`, and
  `ambitious`.

- [#643](https://github.com/sQVe/tau/pull/643)
  [`f4b15dd`](https://github.com/sQVe/tau/commit/f4b15dd62231bf9e31088874b271f803cd749bd2) Thanks
  [@sQVe](https://github.com/sQVe)! - Load TypeScript rules when a manager or worker first reads,
  edits, or writes TypeScript source. Require edits and writes to be reconsidered if their model
  request had not received the rules. Keep activation across reloads and resume, and add
  `/typescript-rules` for shell-only work.

- [#341](https://github.com/sQVe/tau/pull/341)
  [`55f537a`](https://github.com/sQVe/tau/commit/55f537a4236e666196d5c1d68e191343750e3bee) Thanks
  [@sQVe](https://github.com/sQVe)! - The slice flow now writes to Linear without asking you first.
  The slice skill creates and updates the container and slices, and the `slice` tool's `apply` no
  longer asks to confirm writes to your own tickets or its moves back into plan order. start-slice
  moves the slice to In Progress and creates its agent tickets without a preview, and adds a later
  agent ticket inside the slice's outcome the same way. finish-slice posts or updates its audit
  comment without a preview. Each skill reports what it wrote. Filing other tickets, adding
  relations by hand, and cancelling tickets still need your approval.

### Patch Changes

- [#640](https://github.com/sQVe/tau/pull/640)
  [`94c73f8`](https://github.com/sQVe/tau/commit/94c73f87b3dc74c74d42405a593111283ef692b2) Thanks
  [@sQVe](https://github.com/sQVe)! - `subagent_report` accepts a summary over 3,000 characters
  instead of refusing it. The full summary goes to `summary.md` in the assignment folder and into
  the report's evidence. The manager gets the summary cut at the last line break before the limit,
  followed by one line that names the file and the number of characters cut. A report without the
  required headings is still refused.

- [#289](https://github.com/sQVe/tau/pull/289)
  [`c73fbbc`](https://github.com/sQVe/tau/commit/c73fbbccd1fd1786d9120f3a9a43ebb0868acc78) Thanks
  [@sQVe](https://github.com/sQVe)! - `subagent_report` takes an optional `onlyParentCanClear` flag.
  An early incomplete report that sets it, such as for a server the worker may not restart or an
  expired login, is accepted on the first call instead of being refused once. Reports without the
  flag are still refused once, and time blockers keep their rule.

- [#503](https://github.com/sQVe/tau/pull/503)
  [`5fd133e`](https://github.com/sQVe/tau/commit/5fd133e9f09fc36a1c1569d6cb00862a765d4e5a) Thanks
  [@sQVe](https://github.com/sQVe)! - The pr skill lists only required actions as unchecked PR
  items, each with its next action and completion condition. Draft is recommended while required
  work remains, and the user can still publish as draft or as ready. A not-met finish-slice audit is
  saved and no longer stops the PR flow.

- [#543](https://github.com/sQVe/tau/pull/543)
  [`183f1a4`](https://github.com/sQVe/tau/commit/183f1a4fe5ba892018e911f3bf59fce3f5e1b52b) Thanks
  [@sQVe](https://github.com/sQVe)! - Add an `hc` capability module that runs `hc` commands through
  typed replies and one `HcError`.

- [#624](https://github.com/sQVe/tau/pull/624)
  [`b306cef`](https://github.com/sQVe/tau/commit/b306cef9ad07a23c645dd5caa062791b18bab83b) Thanks
  [@sQVe](https://github.com/sQVe)! - Add `scope: "affected"` to `run_tests` for Vitest. It runs
  tests related to the given source and test files without filtering test names. The nextest runner
  rejects this scope and names the supported scopes.

- [#384](https://github.com/sQVe/tau/pull/384)
  [`b9331d6`](https://github.com/sQVe/tau/commit/b9331d64aa0db11f7598f8433626b8faaf372eb4) Thanks
  [@sQVe](https://github.com/sQVe)! - In a short terminal, the `ask_user_question` full preview now
  fits when a worker notice waits. The dialog drops the preview title instead of drawing more rows
  than the terminal has.

- [#554](https://github.com/sQVe/tau/pull/554)
  [`ac6fc12`](https://github.com/sQVe/tau/commit/ac6fc122ca59f1187da9e02c992db825fa1605c9) Thanks
  [@sQVe](https://github.com/sQVe)! - The question dialog's row budget moved into one layout plan
  with no behavior change.

- [#291](https://github.com/sQVe/tau/pull/291)
  [`8c4db61`](https://github.com/sQVe/tau/commit/8c4db6188f5be8b3746a6b3b834741ff8badb10b) Thanks
  [@sQVe](https://github.com/sQVe)! - `ask_user_question` accepts a preview on only some options of
  a question. An option with nothing to show, such as "Cancel", no longer needs a preview, and the
  call no longer fails validation.

- [#379](https://github.com/sQVe/tau/pull/379)
  [`23f561e`](https://github.com/sQVe/tau/commit/23f561ecd6fda8de9e71c5bcc89ef6da24331746) Thanks
  [@sQVe](https://github.com/sQVe)! - After you type an answer in the `ask_user_question` dialog,
  the model must reply in visible text before it asks again. If the typed text asks a question or
  asks for an explanation, the tool result tells the model to answer it and end its turn. Tau
  refuses a new `ask_user_question` call until the model has written visible text after the typed
  answer. Answers made only of chosen options work as before.

- [#463](https://github.com/sQVe/tau/pull/463)
  [`5743381`](https://github.com/sQVe/tau/commit/574338136a73c5260cd6b9833f5ffc9f077c1ac5) Thanks
  [@sQVe](https://github.com/sQVe)! - Restoring an `ask_user_question` dialog after a worker notice
  now keeps a typed answer that equals an option label as typed text, without the option's preview.

- [#340](https://github.com/sQVe/tau/pull/340)
  [`1d955fb`](https://github.com/sQVe/tau/commit/1d955fbfc90d2f0aa383c292095cad0bf234e8ba) Thanks
  [@sQVe](https://github.com/sQVe)! - The manager now starts `browser` and `qa` workers as if the
  agent Chrome profile is already signed in. It asks you to sign in only after a worker reports a
  login page. The `qa` profile and the browser instructions now tell workers to open the page before
  they ask about a login.

- [#288](https://github.com/sQVe/tau/pull/288)
  [`1a365bf`](https://github.com/sQVe/tau/commit/1a365bfed2d07c3e0e1936670d163cc66888be62) Thanks
  [@sQVe](https://github.com/sQVe)! - The codemode guidelines now say that `searchTools()`,
  `describeTool()`, and `describeNamespace()` return promises, so scripts `await` them instead of
  failing with `searchTools(...).map is not a function`.

- [#458](https://github.com/sQVe/tau/pull/458)
  [`73ac66e`](https://github.com/sQVe/tau/commit/73ac66e33755eddecd78b3a6c49faf70a9bde893) Thanks
  [@sQVe](https://github.com/sQVe)! - A bare repository root session is now instructed to read the
  selected worktree's `AGENTS.md` and other applicable rules before planning. The guidance says to
  plan against the default worktree only when no worktree has been selected, and to read the rules
  again when switching worktrees.

- [#534](https://github.com/sQVe/tau/pull/534)
  [`c39938a`](https://github.com/sQVe/tau/commit/c39938a55485f529f287d5d25ee6eaa364758e3f) Thanks
  [@sQVe](https://github.com/sQVe)! - Require change-specific decision evidence in code review and
  before PR publication. Keep approved evidence gaps visible in the preview and PR body, and recheck
  relevant changes before publishing.

- [#299](https://github.com/sQVe/tau/pull/299)
  [`fa1ff02`](https://github.com/sQVe/tau/commit/fa1ff0240bf64dc3819e2d5f9a71a69530a1edd2) Thanks
  [@sQVe](https://github.com/sQVe)! - A malformed saved task in a supported format now blocks a
  follow-up of the same task instead of being skipped as retired.

- [#325](https://github.com/sQVe/tau/pull/325)
  [`3907fb4`](https://github.com/sQVe/tau/commit/3907fb40ea2f1693551547bd011e970096aebc66) Thanks
  [@sQVe](https://github.com/sQVe)! - Bound codemode output to 4,000 tokens per script in the
  manager and in workers. A script that sets `max_output_tokens` higher must give its reason on a
  second line, `// @budget: <reason>`, or it is refused before it runs. Over the budget, Tau keeps
  whole `text()` items, names each cut item, and saves the full output to a file, instead of Pi's
  cut that drops the middle without a name. The codemode guidelines add rules for read batches, for
  not parsing `read` text as JSON, and for launching independent workers together.

- [#621](https://github.com/sQVe/tau/pull/621)
  [`6fa9cdf`](https://github.com/sQVe/tau/commit/6fa9cdf86e0028a206bb4122bd2471c49d145797) Thanks
  [@sQVe](https://github.com/sQVe)! - Fast code reviews now cover only the work under review and aim
  for about five minutes. A review of one ticket on a longer branch targets only that ticket's
  commits. A fix review gets its own short assignment: the fix diff, its callers, and the findings
  it closes. The fast reviewer gets a budget of about five minutes, and its report lists the files
  it did not read, or says none.

- [#293](https://github.com/sQVe/tau/pull/293)
  [`221bb46`](https://github.com/sQVe/tau/commit/221bb464b99636d836ab63e43e3ac9dce227e6da) Thanks
  [@sQVe](https://github.com/sQVe)! - Bound `pr_feedback` read results and report cut bodies and
  lists as gaps. Save the full feedback in `feedback.json` so omitted evidence can be read without
  fetching the pull request again. Saved bodies use chunk arrays that join back to the exact text
  and keep long bodies readable in ranges. Share a log excerpt budget across failing checks, cap
  error text, and return commands for logs cut by the shared budget. Bound the complete serialized
  checks result too, including JSON escaping, metadata, and gaps. Report omitted checks with kept
  and total counts and commands to read check-runs and commit statuses at the validated head, even
  if the pull request moves.

- [#457](https://github.com/sQVe/tau/pull/457)
  [`1510813`](https://github.com/sQVe/tau/commit/1510813276c2999381926892b5f7166c25369b24) Thanks
  [@sQVe](https://github.com/sQVe)! - The brainstorm skill now decides the owning module, the
  helpers to reuse, and the prerequisite refactors. The slice skill carries those choices into the
  container and slice designs and orders each refactor as earlier groundwork.

- [#635](https://github.com/sQVe/tau/pull/635)
  [`c1fb909`](https://github.com/sQVe/tau/commit/c1fb909689aec2b8685528d88d9df258dd23d28d) Thanks
  [@sQVe](https://github.com/sQVe)! - The brainstorm design template has a Usage section before
  Architecture. It shows 2-3 caller or user flows, such as code call sites, CLI commands, or user
  steps, with their inputs and observable results.

- [#295](https://github.com/sQVe/tau/pull/295)
  [`0035b23`](https://github.com/sQVe/tau/commit/0035b23748b3b8614d6a1f555ba6f7db7cf6fe6e) Thanks
  [@sQVe](https://github.com/sQVe)! - The `qa` and `browser` worker profiles now load
  `pi-agent-browser-native` 0.9.3. With the earlier cached version, every `agent_browser_code` call
  timed out before it reached the browser when Pi runs as the compiled binary. The tool now needs
  Node on `PATH`. If your Pi settings load `pi-agent-browser-native`, workers use that version
  instead, so update it to 0.9.1 or later. The browser instructions now say to run `get url` after
  `eval`, `back`, `forward`, `reload`, `state load`, or a tab switch. When a call fails because the
  page is unverified, they say to run `get url` and retry.

- [#638](https://github.com/sQVe/tau/pull/638)
  [`7686381`](https://github.com/sQVe/tau/commit/768638152c615b9eac7242b4fa38df8252b4731a) Thanks
  [@sQVe](https://github.com/sQVe)! - The coding instructions now tell every agent to reuse useful
  coverage, or add a characterization test or equivalence check, before a refactor, and to check
  strings, docs, and serialized names on a rename. The `tdd` skill's failing-test step now applies
  to behavior changes only. The manager prompt drops its refactor line, which workers never saw.

- [#442](https://github.com/sQVe/tau/pull/442)
  [`bb356a8`](https://github.com/sQVe/tau/commit/bb356a8364642d4f899537a4c98f43947b43cb72) Thanks
  [@sQVe](https://github.com/sQVe)! - Linear responses are checked against a schema inside `api`,
  and slice and tracker share one team lookup. Error texts do not change.

- [#350](https://github.com/sQVe/tau/pull/350)
  [`510f55f`](https://github.com/sQVe/tau/commit/510f55f649c9de36b5793b217ea7b73b1090f1a2) Thanks
  [@sQVe](https://github.com/sQVe)! - `qa` and `browser` worker launches take an optional `url` for
  the app under test. Before the worker starts, Tau checks that the worktree exists and that the URL
  answers. A failed check refuses the launch and names the missing worktree or server, such as "no
  server at http://localhost:3000". The worker's task gets the checked URL as an `App URL:` line,
  and the manager guidance tells the manager to pass `url`.

- [#446](https://github.com/sQVe/tau/pull/446)
  [`e9462c6`](https://github.com/sQVe/tau/commit/e9462c65c66756c046bf453fea3c781800309449) Thanks
  [@sQVe](https://github.com/sQVe)! - Every check that a directory sits in `.tau/`, and every
  refusal of a linked file there, now uses one rule. These behaviors changed:

  - `pr_feedback` and `slice` accept a directory whose name starts with `..`, such as `..x`. Only a
    whole `..` segment leaves `.tau/`.
  - Review capture treats a path that climbs out through a backslash, such as `..\x`, as outside the
    repository on every platform.
  - A directory outside its place now reads `<label> must be in .tau/<parent>, not <directory>.`,
    `<label> must sit directly in .tau/<parent>, not <directory>.`,
    `<label> must name a directory in .tau/<parent>, not <directory>.`, or
    `<label> must be named <prefix>* by prepare, not <directory>.` The label is
    `The feedback directory` (`pr_feedback`), `The draft directory` (`slice`, `start_slice`),
    `The body directory` (`pr`), `The review directory` (`code_review`, `pr`), or
    `The draft_review directory` (`draft_review`).
  - A linked file reads `Refusing to read through a symlink: <path>`,
    `Refusing to write through a symlink: <path>`, or the same with `a file with another hard link`
    in place of `a symlink`. This covers the review directory files, the `pr` body, and slice draft
    files.
  - The review directory files, the `pr` body, and slice draft files are refused when they are not a
    regular file, such as a FIFO, with
    `Refusing to <verb> through a file that is not a regular file: <path>`. Before, `code_review`
    and `pr` verify could wait forever to read a FIFO.

- [#359](https://github.com/sQVe/tau/pull/359)
  [`93258ca`](https://github.com/sQVe/tau/commit/93258caa146b73d146dd3ed2544aebeadc1f876f) Thanks
  [@sQVe](https://github.com/sQVe)! - The passive-wait guard no longer refuses a command whose
  heredoc body or quoted text contains a long `sleep`. A real long `sleep` while a worker runs is
  still refused. A worker that fails before readiness now saves its error, and the launch error
  includes it. When Tau was updated on disk after the session loaded it, the launch error says to
  restart the session. A second, different reply to a worker question now says the question already
  has an answer and to use `subagent_follow_up` after the worker stops.

- [#629](https://github.com/sQVe/tau/pull/629)
  [`4c44fcc`](https://github.com/sQVe/tau/commit/4c44fcc49a1e90f5c3919a5df8e22695855b5ea8) Thanks
  [@sQVe](https://github.com/sQVe)! - Replace the ticket draft tool with `ticket` actions to prepare
  drafts, upsert comments by heading, and cancel tickets after checking their state and linked pull
  requests. Keep saved comment IDs in version 3 drafts, while still reading versions 1 and 2.
  Recheck ticket and comment state after confirmation before writing. Add `read` and `apply` to
  create routed tickets from local drafts or update only changed text, binding an existing ticket on
  its first update. Check the state token before writing and ask before updating another person's
  ticket. Report the created ticket if saving its identifier fails. Preserve unbound legacy comment
  IDs in ticket-named directories. Report successful Linear comments when saving their IDs fails.
  Refuse cancellation if the confirmed title or state name changes. Refuse a new ticket when an open
  ticket the viewer created in the route already has the draft's title.

- [#575](https://github.com/sQVe/tau/pull/575)
  [`1e292cb`](https://github.com/sQVe/tau/commit/1e292cba45c13e735276632870c3e83603502a74) Thanks
  [@sQVe](https://github.com/sQVe)! - Codemode cuts output over the budget from one list of output
  segments, so each cut item's text and its number and first line come from the same record. The
  output does not change.

- [#435](https://github.com/sQVe/tau/pull/435)
  [`146131b`](https://github.com/sQVe/tau/commit/146131b0e6e195f2de33adc5a6319f1d8ad279de) Thanks
  [@sQVe](https://github.com/sQVe)! - `src/command.ts` now owns the command runtime type, JSON
  parsing, and the output check that the GitHub, Linear, and tuicr readers shared. `errorMessage`
  prints the JSON of an object without a message.

- [#545](https://github.com/sQVe/tau/pull/545)
  [`5a5b90e`](https://github.com/sQVe/tau/commit/5a5b90ee5a42adef3808b53fba7585cb22bf23e2) Thanks
  [@sQVe](https://github.com/sQVe)! - The commit tool passes an explicit cancelled or committed
  result from each group, so only a real commit carries a SHA and a hook report. Its tool results
  stay the same.

- [#477](https://github.com/sQVe/tau/pull/477)
  [`ad0360d`](https://github.com/sQVe/tau/commit/ad0360dc0a82d34c33d2774e6dd198bd7d19c12a) Thanks
  [@sQVe](https://github.com/sQVe)! - The `commit` tool no longer treats a failed HEAD read as an
  unborn branch. When Git cannot read HEAD, the tool stops, leaves staging untouched, and reports
  Git's error. Only a branch with no commit counts as having no HEAD.

- [#487](https://github.com/sQVe/tau/pull/487)
  [`d0279f5`](https://github.com/sQVe/tau/commit/d0279f5a1d5be219fd8e60570eacb3aa75c05201) Thanks
  [@sQVe](https://github.com/sQVe)! - The commit guard now decodes `$'...'` text as Bash does, so it
  blocks `git commit` spelled with escapes, such as `git $'com\x6dit'` or `$'g\x69t' commit`. Text
  such as `echo $'a\tb'` is still allowed. Inside double quotes and heredoc bodies, the guard now
  reads `$'` as plain text, as Bash does, so it sees a `git commit` substitution such as
  `echo "$'$(git commit)'"`.

- [#303](https://github.com/sQVe/tau/pull/303)
  [`c7d5b8b`](https://github.com/sQVe/tau/commit/c7d5b8be272096af0193f743953c738e9763443f) Thanks
  [@sQVe](https://github.com/sQVe)! - The commit guard no longer decodes escapes in `$'...'`
  strings. It still blocks plain `git commit` commands in bash.

- [#294](https://github.com/sQVe/tau/pull/294)
  [`8c259e6`](https://github.com/sQVe/tau/commit/8c259e6cc39b2be519b6487fe7020278a66ecf02) Thanks
  [@sQVe](https://github.com/sQVe)! - Allow bash commands that inspect commit data or use shell
  substitutions without creating a commit. Keep blocking commit aliases and commit commands in Git's
  shell options. Explain how to amend or fix up a commit with the `commit` tool when the guard
  blocks bash.

- [#294](https://github.com/sQVe/tau/pull/294)
  [`8c259e6`](https://github.com/sQVe/tau/commit/8c259e6cc39b2be519b6487fe7020278a66ecf02) Thanks
  [@sQVe](https://github.com/sQVe)! - Commit staged renames when a group lists both the old and new
  paths. Reject all unknown paths before staging and list them in one error. Continue to accept
  deleted files that Git tracks.

- [#354](https://github.com/sQVe/tau/pull/354)
  [`06b3c02`](https://github.com/sQVe/tau/commit/06b3c02cc9da879c49297fcd35f77f9d0a5b7187) Thanks
  [@sQVe](https://github.com/sQVe)! - The `commit` tool now runs alone, after the other tool calls
  of its turn, so a Git command in the same turn no longer fails it on `index.lock`. A rejected
  subject now lists the allowed types and the scope characters. A rejected sensitive path names the
  pattern it matched. The `fixup` schema states that an amend needs a `body`.

- [#494](https://github.com/sQVe/tau/pull/494)
  [`38a4a02`](https://github.com/sQVe/tau/commit/38a4a022b7f8082a1e012ac88e6665c7abb4d0ae) Thanks
  [@sQVe](https://github.com/sQVe)! - `code-quality` compares a slice's code with its planned
  structure when it has a ticket. A harmful departure joins the finding it causes. A departure that
  improves on the plan goes in the report as a plan-correction note, which triage does not act on.
  `start-slice` passes the slice to code-quality as the ticket under review.

- [#583](https://github.com/sQVe/tau/pull/583)
  [`f1eb357`](https://github.com/sQVe/tau/commit/f1eb3579d2755ec554ed720a63db41635cca1493) Thanks
  [@sQVe](https://github.com/sQVe)! - Review capture completion decides from the record its caller
  already read. Inspection, coverage, and the fix chain check each use one read of `capture.json`,
  so a record replaced during a check can no longer make the decision and the returned record
  disagree.

- [#337](https://github.com/sQVe/tau/pull/337)
  [`961d1c5`](https://github.com/sQVe/tau/commit/961d1c5e2c6d06db8834dceb828797135d556f2e) Thanks
  [@sQVe](https://github.com/sQVe)! - The `pr` skill now writes pull request bodies of about 100 to
  150 words. Verification lists only outcomes and gaps, and review history, commit SHAs, and test
  counts move to the session report. After publishing, `pr` may post one self-review with inline
  comments for deliberate hunks that need a reason. `pr_feedback` skips a review thread the viewer
  started while only the viewer has commented in it, and lists it once anyone else replies.

- [#444](https://github.com/sQVe/tau/pull/444)
  [`232b4d1`](https://github.com/sQVe/tau/commit/232b4d1a9e4e53eac266bc6965f183aaa74dd8bb) Thanks
  [@sQVe](https://github.com/sQVe)! - A per-repository config entry, such as
  `fullCheck.repositories.<owner/name>`, now applies only when the `origin` remote is on
  `github.com`. A repository with the same `owner/name` on another host, or a local `file:` remote,
  gets no entry. The tracker lines and the full check say when `origin` is not on `github.com`. An
  SSH Host alias that points to `github.com` still counts.

- [#320](https://github.com/sQVe/tau/pull/320)
  [`8acb650`](https://github.com/sQVe/tau/commit/8acb65068ae0b6d4b7db8c8a5ccbb4b6096af0bd) Thanks
  [@sQVe](https://github.com/sQVe)! - Remove the `subagent_history` tool and the `/subagents`
  command. Subagents now tracks only workers launched by the current session, live or stopped.
  Follow-ups refuse workers from other sessions, including forks. The worker widget, status,
  replies, cancellation, and reattachment after the same session restarts remain available. Task
  records older than the current format are skipped without upgrades or changes to their saved
  files.

- [#428](https://github.com/sQVe/tau/pull/428)
  [`99622cc`](https://github.com/sQVe/tau/commit/99622ccc66c73c9705891c0a6857f0b72c0b0b18) Thanks
  [@sQVe](https://github.com/sQVe)! - Cut the `pr` and `ask_user_question` tool descriptions to
  their budgets.

- [#430](https://github.com/sQVe/tau/pull/430)
  [`fad62d3`](https://github.com/sQVe/tau/commit/fad62d38c6ced78b2ace8242afa40330848a0382) Thanks
  [@sQVe](https://github.com/sQVe)! - The `pr_feedback`, `code_review`, `stack`, `full_check`,
  `mutation_check`, and `tracker_evidence` tool descriptions now fit their budgets. They keep every
  action and the result fields callers act on, and drop internals and error lists. The commit tool
  guidelines no longer repeat the sensitive-path rule the tool enforces. The manager session is
  about 11,000 characters smaller.

- [#626](https://github.com/sQVe/tau/pull/626)
  [`e4cde0a`](https://github.com/sQVe/tau/commit/e4cde0a1ca37b7f0998d6d4fc6b8ee4bdf7ee224) Thanks
  [@sQVe](https://github.com/sQVe)! - Shorten the pr and pr-feedback skills by stating each rule
  once and linking to its owner.

- [#317](https://github.com/sQVe/tau/pull/317)
  [`d182b29`](https://github.com/sQVe/tau/commit/d182b29bd2ebc1da35a14552175a58325390df6f) Thanks
  [@sQVe](https://github.com/sQVe)! - Remove duplicate subagents worker rules and move native
  session setup into the controller without changing worker behavior.

- [#615](https://github.com/sQVe/tau/pull/615)
  [`b9e77f2`](https://github.com/sQVe/tau/commit/b9e77f23bd8a235e9d7543204437dc79db7a1155) Thanks
  [@sQVe](https://github.com/sQVe)! - Handovers and worker answers now go through each session's
  inbox socket, and nothing types into another agent's terminal. `handover` `send` returns `queued`
  only after the receiving session has saved the message, and the manager answers a worker question
  with `subagent_answer`. A bash `hc send` or `hc keys` in a Tau session is refused. Running
  managers and workers must `/reload` or restart to get the new inbox and `subagent_answer`.

- [#589](https://github.com/sQVe/tau/pull/589)
  [`031a39c`](https://github.com/sQVe/tau/commit/031a39c12176738d6810a09d3d9332736c389f84) Thanks
  [@sQVe](https://github.com/sQVe)! - Deliver worker reports, questions, and ended notices only to
  the manager session that launched the worker.

- [#261](https://github.com/sQVe/tau/pull/261)
  [`be4fa0b`](https://github.com/sQVe/tau/commit/be4fa0b006b4f88acd7ff5804e729cfa5de36427) Thanks
  [@sQVe](https://github.com/sQVe)! - `slice` adds a Mermaid flowchart of the `blocked-by` edges to
  its preview when the slices branch or join. The `pr` fallback body allows one diagram under
  Decisions when the PR changes how parts connect. The `explain` snippet asks for a diagram when the
  change alters how parts connect. `diagram` can draw records, such as planned slice tickets, as
  well as code.

- [#574](https://github.com/sQVe/tau/pull/574)
  [`db68db6`](https://github.com/sQVe/tau/commit/db68db66a116ff7ef51c49a8c36f8877576fca6d) Thanks
  [@sQVe](https://github.com/sQVe)! - `draft_review` `collect` ends the tuicr terminal from `open`
  before it waits for tuicr to exit. An answer given while tuicr is still open no longer fails with
  a timeout. Comments submitted in tuicr and saved edits are collected. Text not yet submitted in
  tuicr is lost.

- [#536](https://github.com/sQVe/tau/pull/536)
  [`b8b7346`](https://github.com/sQVe/tau/commit/b8b7346b63245769c2c3ed3af37c067a1cba0cc9) Thanks
  [@sQVe](https://github.com/sQVe)! - `draft_review` collect no longer overwrites a draft that was
  replaced or grew after collect read it. The changed file is reported as a conflict and keeps its
  new content. An `hc` failure during collect now names the review record directory, and the record
  stays so collect can run again.

- [#577](https://github.com/sQVe/tau/pull/577)
  [`217d350`](https://github.com/sQVe/tau/commit/217d3508e73ccf67a5f6180f38e89c455bcdffd8) Thanks
  [@sQVe](https://github.com/sQVe)! - Draft review keeps each reviewed file's `.tau` path and staged
  path together as one pair while it runs. Collect no longer matches the two lists by position. The
  saved review record keeps its format.

- [#436](https://github.com/sQVe/tau/pull/436)
  [`12d0f11`](https://github.com/sQVe/tau/commit/12d0f114be63e617f2dd652462c744ceb96c8131) Thanks
  [@sQVe](https://github.com/sQVe)! - `draft_review` shows files in tuicr in the order of the
  `paths` you pass. Staged names now start with order numbers, such as
  `01-pr-run-5ASmpd/1-title.md`, so the PR drafts of a stack no longer show in random order.
  Comments and edits still come back under their `.tau` paths, and reviews opened before this change
  still collect.

- [#408](https://github.com/sQVe/tau/pull/408)
  [`fb37a25`](https://github.com/sQVe/tau/commit/fb37a25a85c868cc158f4f6bd686e41f384b00d8) Thanks
  [@sQVe](https://github.com/sQVe)! - `draft_review` no longer writes outside the reviewed `.tau/`
  files. It refuses a hard-linked file, and `collect` refuses a missing original copy or a saved
  path outside the reviewed files before it deletes a comment or writes a file. It rechecks each
  real file right before its write-back.

- [#485](https://github.com/sQVe/tau/pull/485)
  [`d1661d5`](https://github.com/sQVe/tau/commit/d1661d5406d2254c4a156ffa87fb824448dcec9d) Thanks
  [@sQVe](https://github.com/sQVe)! - `#` snippet completion works again below a block quote that
  holds an unclosed code fence. The fence now ends when its quote ends.

- [#292](https://github.com/sQVe/tau/pull/292)
  [`196d0aa`](https://github.com/sQVe/tau/commit/196d0aa324e09945dea7af5f6ce40f787753c818) Thanks
  [@sQVe](https://github.com/sQVe)! - End the manager's turn when a worker launch or follow-up
  refuses because worker capacity is full. If other tool results keep the turn running, block the
  next tool calls and end the turn. Allow tools again when a worker notice or user message arrives.
  Check capacity refusal before other tool guards so blocked calls also end the turn.

- [#631](https://github.com/sQVe/tau/pull/631)
  [`b5dd29f`](https://github.com/sQVe/tau/commit/b5dd29fa7507c9a31d1f7f66c2426aeb802c386e) Thanks
  [@sQVe](https://github.com/sQVe)! - Make focused runs on Vitest 2.1.0 or later select exact file
  paths. A selected file no longer runs other test files whose paths contain its name. Older Vitest
  versions keep CLI substring file matching.

- [#637](https://github.com/sQVe/tau/pull/637)
  [`e85097d`](https://github.com/sQVe/tau/commit/e85097d15f3d5b9e44a6b07c07e196fab02fd66c) Thanks
  [@sQVe](https://github.com/sQVe)! - The `fix-bug` skill tests the shared premise after two fixes
  based on the same diagnosis fail the same reproduction, instead of writing a third fix on it. It
  also reverts changes made for refuted hypotheses, so only lines the diagnosis supports ship.

- [#492](https://github.com/sQVe/tau/pull/492)
  [`8d47a35`](https://github.com/sQVe/tau/commit/8d47a35c2d89a36097b8b967aeae5ad38d3ceb7e) Thanks
  [@sQVe](https://github.com/sQVe)! - Triage now fixes supported structure findings on the user's
  own work in the branch without asking, when behavior stays the same, every caller is in the
  repository, and checks cover the change. It asks once, in one batched question that recommends
  fixing in the branch, only when the fixes would grow the change a lot, need a design decision,
  have uncertain behavior, or touch another stack slice. It recommends a follow-up ticket only when
  code outside the repository uses the changed contract. The `restructure` label now marks such
  large or risky fixes instead of any edit outside the target.

- [#566](https://github.com/sQVe/tau/pull/566)
  [`5fc30b9`](https://github.com/sQVe/tau/commit/5fc30b9b79581a52ba3c3d26a007a87688487d3a) Thanks
  [@sQVe](https://github.com/sQVe)! - Add the `subagent_follow_up` tool. It resumes an ended worker
  from its saved Pi session in a new `hc` child with the saved loadout and package paths, a new
  assignment file, and a fresh deadline. It refuses a missing session file, a session a running Tau
  worker uses, and an editing follow-up without acceptance criteria.

- [#473](https://github.com/sQVe/tau/pull/473)
  [`9dfce63`](https://github.com/sQVe/tau/commit/9dfce63b0458fdbcbc5e0c691e32c4d1cea78532) Thanks
  [@sQVe](https://github.com/sQVe)! - Workers no longer get the `full_check` tool. The PR step runs
  the only full check, and workers run focused tests and the check stage that failed.

- [#475](https://github.com/sQVe/tau/pull/475)
  [`0c970dd`](https://github.com/sQVe/tau/commit/0c970ddb1ab69d1eaec0e67a15dd1d8d2d7b481f) Thanks
  [@sQVe](https://github.com/sQVe)! - `full_check` reuses a passing log for the same files and
  command, not the same commit and base. A commit or amend that changes no files no longer reruns
  the check, and `full_check` takes no `base`. The `pr` evidence reports `fullCheck` as missing when
  the newest record ran another command.

- [#633](https://github.com/sQVe/tau/pull/633)
  [`a41e20f`](https://github.com/sQVe/tau/commit/a41e20f3b7494ef8d470f339409dea8d19b2adb3) Thanks
  [@sQVe](https://github.com/sQVe)! - Return ownership status and reasons from code_review capture
  and pr evidence. Review, PR, triage, and slice skills read this evidence instead of comparing
  authors, and treat work as the user's own only when the status is own.

- [#629](https://github.com/sQVe/tau/pull/629)
  [`4c44fcc`](https://github.com/sQVe/tau/commit/4c44fcc49a1e90f5c3919a5df8e22695855b5ea8) Thanks
  [@sQVe](https://github.com/sQVe)! - Use the ticket tool in tracker, review, quality, and slice
  audit skills for checked writes and comment updates.

- [#278](https://github.com/sQVe/tau/pull/278)
  [`188b6f0`](https://github.com/sQVe/tau/commit/188b6f072dc98b477f2145d196c8bcdc1c5a8a43) Thanks
  [@sQVe](https://github.com/sQVe)! - `bulk_read` is removed, and stock `read` results are no longer
  trimmed. The bundled `scout`, `reviewer`, and `worker` profiles get `codemode` and gather evidence
  with scripts. The `qa` and `browser` profiles do not. A custom profile that still lists
  `bulk_read` fails at startup with the missing-tool error.

- [#439](https://github.com/sQVe/tau/pull/439)
  [`356db76`](https://github.com/sQVe/tau/commit/356db76b08c6cd349c0b361fac1edcd6db2196e9) Thanks
  [@sQVe](https://github.com/sQVe)! - Move the codemode and instruction code into two modules. In
  the main session, the codemode guidelines now follow the workflow instructions in the system
  prompt.

- [#539](https://github.com/sQVe/tau/pull/539)
  [`11260cc`](https://github.com/sQVe/tau/commit/11260cc423cf922f495ed3346a797e73677e6250) Thanks
  [@sQVe](https://github.com/sQVe)! - Command output that splits a multibyte UTF-8 character across
  pipe reads is now decoded correctly instead of showing replacement characters.

- [#567](https://github.com/sQVe/tau/pull/567)
  [`5276d3d`](https://github.com/sQVe/tau/commit/5276d3d5998b14e9c78c70ab292fac824f85961d) Thanks
  [@sQVe](https://github.com/sQVe)! - The handover, worktree, and retrospective skills, the workflow
  rules, and the `panes` and `demo` snippets now use `hc` and `herdr-app`. The worktree skill opens
  a new worktree as a herdr-app space, and the handover skill starts Pi in the checkout's space when
  no Pi runs there. Skills that launch workers now need an `hc` terminal.

- [#474](https://github.com/sQVe/tau/pull/474)
  [`473d199`](https://github.com/sQVe/tau/commit/473d1997d240df4d7fd8c9f4b39596bb9a16a142) Thanks
  [@sQVe](https://github.com/sQVe)! - Read only the current session's worker records for the worker
  widget, status, replies, cancellation, notices, and name allocation, so a waiting manager no
  longer uses a CPU core when many older records exist. Delete a stopped worker's records 14 days
  after their last write, keeping running workers, unconfirmed cleanups, and the predecessors that
  kept follow-ups use. Refuse a follow-up of a worker last written more than 13 days ago.

- [#530](https://github.com/sQVe/tau/pull/530)
  [`ff0b112`](https://github.com/sQVe/tau/commit/ff0b112b343952f7382b11972fa6b614559dcd41) Thanks
  [@sQVe](https://github.com/sQVe)! - Review captures no longer fail when Git prints its line-ending
  conversion warning for a CRLF file that `.gitattributes` normalizes. Other stderr output and
  failed Git commands still fail the capture.

- [#464](https://github.com/sQVe/tau/pull/464)
  [`741e9b6`](https://github.com/sQVe/tau/commit/741e9b62986cf70f23b5b4d5e9cce4177061911e) Thanks
  [@sQVe](https://github.com/sQVe)! - The wait guard no longer refuses a Bash command whose shell
  comment mentions a long `sleep`, a loop, or a watcher, such as `printf ok # sleep 600`. A `#`
  starts a comment only at the start of a word and outside quotes, so `echo a#b; sleep 600` is still
  refused. A command with a command substitution keeps its comments, because the guard cannot follow
  quotes nested inside it.

- [#272](https://github.com/sQVe/tau/pull/272)
  [`47fae6b`](https://github.com/sQVe/tau/commit/47fae6bc4f8f4ad0667bda41ae169a3ada1ace19) Thanks
  [@sQVe](https://github.com/sQVe)! - Codemode scripts can no longer see or call the worker controls
  `subagent_report`, `subagent_question`, and `subagent_progress`, the questionnaire
  `ask_user_question`, or the orchestration tools `subagent`, `subagent_follow_up`,
  `subagent_reply`, and `subagent_cancel`. The model still calls them directly. Scripts can still
  call `subagent_status`.

- [#353](https://github.com/sQVe/tau/pull/353)
  [`c3163f9`](https://github.com/sQVe/tau/commit/c3163f920160c66ce33e3d7216da10915c37ac4d) Thanks
  [@sQVe](https://github.com/sQVe)! - Move subagents launch checks, report acceptance, and report
  reminders out of the extension roots into their own files, without changing worker behavior. The
  manager prompt now gives each delegation policy its own list item, with the same words.

- [#275](https://github.com/sQVe/tau/pull/275)
  [`2e56652`](https://github.com/sQVe/tau/commit/2e566525e41a2472c5f52abe4a32186f1a5eddf7) Thanks
  [@sQVe](https://github.com/sQVe)! - The worker bash guard keeps a `bash` result's
  `structuredContent` when it caps the output. A codemode script in a worker session now gets the
  full structured result, with `output`, `truncated`, `full_output_path`, and `exit_code`, instead
  of the capped text. The model still sees the capped text, and the guard still saves the full text
  privately.

- [#270](https://github.com/sQVe/tau/pull/270)
  [`910508d`](https://github.com/sQVe/tau/commit/910508ddfdc27a01aec4e730474acbf457f0c172) Thanks
  [@sQVe](https://github.com/sQVe)! - The `tdd` hint keeps a tool result's `structuredContent` when
  it changes its text. A codemode script that calls `bash` now gets the structured result after a
  `tdd` hint instead of a plain string. The worker bash guard still returns a plain string when it
  caps `bash` output.

- [#632](https://github.com/sQVe/tau/pull/632)
  [`27b0e82`](https://github.com/sQVe/tau/commit/27b0e8228d7c387a7e5f0f12d4d5435a999a4030) Thanks
  [@sQVe](https://github.com/sQVe)! - The code-review report template defines a known-review
  register. When more than one independent review of a change is known, the pr and pr-feedback
  skills list each report with its scope and the current disposition of each finding before any
  overall review claim. Resolved threads no longer imply that every review passed. Single-review
  flows add nothing.

- [#529](https://github.com/sQVe/tau/pull/529)
  [`c7d7bb8`](https://github.com/sQVe/tau/commit/c7d7bb809076c15fe3fafd929835cdccedddf60f) Thanks
  [@sQVe](https://github.com/sQVe)! - Worker launches no longer refuse every edit to the skill tool
  list until `/reload`. The list moves from `src/skillTools.ts` to `src/skillTools.json`. A launch
  refuses only when the file lists a tool this Pi session did not register, and the message names
  that tool and says to run `/reload`. A file that cannot be read or parsed refuses the launch with
  a message to fix `src/skillTools.json`. Moving a tool between skills launches without a reload,
  and each worker gets the tools the file assigns to its skills.

- [#594](https://github.com/sQVe/tau/pull/594)
  [`277f131`](https://github.com/sQVe/tau/commit/277f131cbf3ea05d6379bf2b6e56adf59d4aa30e) Thanks
  [@sQVe](https://github.com/sQVe)! - TDD file roles are now two separate facts: a file can be a
  test file, a production file, or both. Each runner decides whether a file that matches both glob
  lists is allowed to hold both roles. Vitest keeps its current rule, so a Vitest test file is never
  also a production file. This prepares Tau for a Rust runner whose unit tests live in `src/`.

- [#286](https://github.com/sQVe/tau/pull/286)
  [`d602d11`](https://github.com/sQVe/tau/commit/d602d11c00b493794078e464d2f401b4b23ea759) Thanks
  [@sQVe](https://github.com/sQVe)! - Codemode scripts can no longer call `write`, `edit`, `commit`,
  or `run_tests`, in the manager or in workers. The model still calls them directly. The codemode
  guidelines and the scout, reviewer, and worker profiles now say to call `read` and `bash` directly
  for a single lookup, and to use codemode only to batch several calls or filter output. Scripts
  print strings instead of result objects and start with a 4000-token output limit.

- [#349](https://github.com/sQVe/tau/pull/349)
  [`8100253`](https://github.com/sQVe/tau/commit/8100253208b0dad6192a0bd70486762c1b69cb7a) Thanks
  [@sQVe](https://github.com/sQVe)! - `subagent_report` refuses a summary over 3,000 characters and
  asks the worker to save the details to a file and resend a shorter summary. The worker profiles
  give the same limit. Ticket templates aim for about 250 words with details in linked files, the PR
  fallback template states its 100 to 150 word target, and the manager prompt asks for replies that
  lead with the answer and aim for about 150 words.

- [#425](https://github.com/sQVe/tau/pull/425)
  [`e11b596`](https://github.com/sQVe/tau/commit/e11b596f168abcea3a2eabbd6c7a385974721480) Thanks
  [@sQVe](https://github.com/sQVe)! - `tracker_draft` loads again. Its parameters were a union of
  two objects, which tool hosts refuse, so they are now one object whose `field` and `value` apply
  to `record`. `record` refuses a call without them.

- [#541](https://github.com/sQVe/tau/pull/541)
  [`34181d7`](https://github.com/sQVe/tau/commit/34181d73b750eef228b494b35a1a7e955482ce7e) Thanks
  [@sQVe](https://github.com/sQVe)! - Tau detects a worker process from `TAU_ROLE=worker` instead of
  from the task record folder. The record folder path stays in `TAU_WORKER_RECORD`, so a process
  with only the folder set runs as a manager.

- [#440](https://github.com/sQVe/tau/pull/440)
  [`7186f40`](https://github.com/sQVe/tau/commit/7186f401128bd78011d5dcde51fe84c50a4a18b8) Thanks
  [@sQVe](https://github.com/sQVe)! - Merge the parsed-data helpers into `src/schema.ts` and the
  worker process contract into `src/worker.ts`. Every `isRecord` copy now uses the shared one.

- [#420](https://github.com/sQVe/tau/pull/420)
  [`ce0c2d4`](https://github.com/sQVe/tau/commit/ce0c2d4eeda45cf114d824ee68ff1c75bb77185e) Thanks
  [@sQVe](https://github.com/sQVe)! - `docs/skill-authoring.md` now covers skills and the tools they
  call, and replaces the separate tool authoring guide. It says what a tool description holds and
  sets a budget of 1,000 characters for a one-action tool and 3,000 for a multi-action tool.

- [#540](https://github.com/sQVe/tau/pull/540)
  [`3817123`](https://github.com/sQVe/tau/commit/3817123a15fddb2c401673294e9f15b84eacb276) Thanks
  [@sQVe](https://github.com/sQVe)! - Merge watch reads `gh pr merge --auto` with the shared shell
  parser. It now finds merges in `$(...)`, backticks, subshells, and expanding heredoc bodies, and
  reads the right pull request across line continuations and comments. A command the parser rejects
  starts no watch.

  The shared shell parser no longer lists commands from a heredoc delimiter word, which the shell
  does not run. The commit guard and the wait guard use the same parser, so they also stop reading
  those commands.

- [#432](https://github.com/sQVe/tau/pull/432)
  [`223fba5`](https://github.com/sQVe/tau/commit/223fba5c893ac432ed89f0591e765b6cf24b5769) Thanks
  [@sQVe](https://github.com/sQVe)! - Config code lives in one `src/config/` module. This is an
  internal move with no change in behavior.

- [#438](https://github.com/sQVe/tau/pull/438)
  [`db8a36e`](https://github.com/sQVe/tau/commit/db8a36e50c47e9ca5329e34b61a2d479ec31fa76) Thanks
  [@sQVe](https://github.com/sQVe)! - The slice, start, ticket draft, `pr_feedback`, and full check
  records now share one read path and one atomic write path. These error texts changed:

  - A `pr_feedback` record that is not JSON, has the wrong shape, or is newer than Tau reads names
    the record: `Malformed replies record <path>: ...`, `Malformed posted record <path>: ...`,
    `Malformed pull request record <path>: ...`, and
    `Replies record <path> has a newer format than this Tau reads. Update Tau, then restart the session.`
    (also `Posted record`, `Pull request record`). Before, the texts started with
    `Malformed <path>:` or `<path> has a newer format ...`.
  - A repository that fails to parse in `pull-request.json` now reads
    `Malformed pull request record <path>: ...`, where it read `Malformed <path>: ...`.
  - Saving a record now refuses a symlink with `Refusing to write through a symlink: <path>`. The
    `pr_feedback` and full check records and `draft.json` did not refuse symlinks before.
  - A failed full check record save no longer leaves a `.tmp` file.

- [#549](https://github.com/sQVe/tau/pull/549)
  [`462578c`](https://github.com/sQVe/tau/commit/462578c8e5f1635ea33206d25a3c0d0fce6234b7) Thanks
  [@sQVe](https://github.com/sQVe)! - Move the statusbar footer and the Tau skill catalog loading
  out of their extension entry files. No behavior changes.

- [#571](https://github.com/sQVe/tau/pull/571)
  [`b6e041c`](https://github.com/sQVe/tau/commit/b6e041ce6110592e60db6d58021edc027e27ddf1) Thanks
  [@sQVe](https://github.com/sQVe)! - Move the default-base rule of `mutation_check` from the check
  record module into the mutation tool. The tool's behavior is unchanged.

- [#622](https://github.com/sQVe/tau/pull/622)
  [`c8d4afb`](https://github.com/sQVe/tau/commit/c8d4afb0ca1085ffda4dc59a6a4f9a939d332acc) Thanks
  [@sQVe](https://github.com/sQVe)! - The start-slice skill runs `mutation_check` once after the
  last worker of a slice, with the slice's merge base as `base`. A worker on an agent ticket of a
  slice skips the mutation step of the tdd skill, so later workers no longer mutate the work of
  earlier ones again.

- [#460](https://github.com/sQVe/tau/pull/460)
  [`86eea3b`](https://github.com/sQVe/tau/commit/86eea3bb620c56ea2cf90c121f027d1667063411) Thanks
  [@sQVe](https://github.com/sQVe)! - `mutation_check` now fails on a mutation report whose survivor
  has a missing or non-Boolean `covered` field, or a line below 1. Before, it listed such a survivor
  as covered.

- [#584](https://github.com/sQVe/tau/pull/584)
  [`94106bb`](https://github.com/sQVe/tau/commit/94106bb17cf338c07d78191be0bc6d7c7a88d60b) Thanks
  [@sQVe](https://github.com/sQVe)! - The worktree and handover skills name a new herdr-app space
  with a short lowercase title of what the work does, instead of the ticket ID or branch. They still
  find a reused space by its folder and never rename it.

- [#306](https://github.com/sQVe/tau/pull/306)
  [`43135cf`](https://github.com/sQVe/tau/commit/43135cfb63b121201d1db51ff23cda0a2be706ac) Thanks
  [@sQVe](https://github.com/sQVe)! - Fix PR target and evidence actions so a named remote works
  when the branch's push config names a removed remote.

- [#456](https://github.com/sQVe/tau/pull/456)
  [`47c90f7`](https://github.com/sQVe/tau/commit/47c90f77bdfc2d5780ec47ec70fea4adb561f778) Thanks
  [@sQVe](https://github.com/sQVe)! - Recover full-check locks held by zombie-only command groups.
  Keep locks for permission-denied command groups even when the process table omits them. Share
  process lifecycle ownership across checks, workers, reviews, and command runners so they use the
  same liveness and stopping rules. Do not start a full check cancelled while acquiring its lock.
  Release that lock so the next check can proceed. Count separately captured stdout as activity so a
  command producing output is not stopped as idle.

  Refuse already-cancelled QA URL commands before spawning a shell. Handle spawn errors when
  cancellation occurs during startup so a missing shell cannot crash the session.

- [#599](https://github.com/sQVe/tau/pull/599)
  [`610de4c`](https://github.com/sQVe/tau/commit/610de4c98bd8f17cde29d2dc76a0f761a382b9b9) Thanks
  [@sQVe](https://github.com/sQVe)! - TDD: add the `nextest` runner for Rust projects. Set
  `tdd.runner` to `nextest` to run tests with `cargo nextest`. The runner builds the tests with
  `cargo nextest list`, then runs them with `cargo nextest run` under one deadline. It reads results
  only from a JUnit report in the diagnostics directory. It keeps each test's binary ID and reports
  a per-test timeout as a timeout, unless the nextest profile sets `on-timeout = "pass"`, which
  makes nextest report the test as passed. When `cargo-nextest` is not on `PATH`, the result says
  how to install it. Results do not name a test file yet, so a nextest run cannot establish RED.

- [#579](https://github.com/sQVe/tau/pull/579)
  [`3c184ad`](https://github.com/sQVe/tau/commit/3c184ad8f790e2da324c20cfb64e86d8dbf548d3) Thanks
  [@sQVe](https://github.com/sQVe)! - Move the rule that decides whether a saved description matches
  a Linear description into its own module, `src/linear/descriptionMatch.ts`. `slice` and
  `start_slice` use it as before. Behavior is unchanged.

- [#547](https://github.com/sQVe/tau/pull/547)
  [`5f686f3`](https://github.com/sQVe/tau/commit/5f686f30bd9a5d6e7657cf52e9409982ffc58dc7) Thanks
  [@sQVe](https://github.com/sQVe)! - Snippets read their frontmatter with Pi's YAML parser. A
  snippet with malformed frontmatter now shows a warning that names its file instead of loading with
  guessed fields.

- [#548](https://github.com/sQVe/tau/pull/548)
  [`4ae6e54`](https://github.com/sQVe/tau/commit/4ae6e540a713bcdd322383d3a97bdb4a7787eede) Thanks
  [@sQVe](https://github.com/sQVe)! - The `stack` tool's decisions take normalized facts, so a
  required read that failed or never ran gives `unknown` or `stop` instead of looking like "no
  stack". The `chain` action reads one pull request view for a one-PR stack. It reads the default
  branch only when no GitHub stack gives the trunk, so a failed default-branch read no longer stops
  a stacked chain.

- [#587](https://github.com/sQVe/tau/pull/587)
  [`90dec05`](https://github.com/sQVe/tau/commit/90dec05b941a9e3b84da475d13f3f71d1640a91b) Thanks
  [@sQVe](https://github.com/sQVe)! - Tau now builds against pi 1.5.0.

- [#422](https://github.com/sQVe/tau/pull/422)
  [`8174339`](https://github.com/sQVe/tau/commit/817433979dbf328a97c7b1ff675c2991b8a51076) Thanks
  [@sQVe](https://github.com/sQVe)! - The tdd skill now says where a test that kills a mutation
  survivor goes: in the owner's existing behavior test file, or as a row in its decision table. No
  test file is named after a campaign or a test technique. A survivor in text that no caller can
  observe gets no test and stays in the open list.

- [#318](https://github.com/sQVe/tau/pull/318)
  [`0a5409a`](https://github.com/sQVe/tau/commit/0a5409acc689ad74124ddb1b28dcb9645ca7dd3f) Thanks
  [@sQVe](https://github.com/sQVe)! - Use plain errors for failed PR feedback posts and slice
  applies. Keep failure messages and causes unchanged, including the writes to check before a retry.

- [#628](https://github.com/sQVe/tau/pull/628)
  [`a8cb474`](https://github.com/sQVe/tau/commit/a8cb4740d081d8717c564d389cecbe305eb3c7ce) Thanks
  [@sQVe](https://github.com/sQVe)! - Planning now reads applicable decision records before
  proposing choices. Brainstorm, slice, and start-slice carry record constraints into designs and
  tickets, with needed record updates and mechanical checks assigned as acceptance work. Slice
  audits always include decision evidence from current code reviews and name missing or stale
  evidence as gaps. PR publication reuses a current audit's decision evidence under the same
  publication gate and recheck rules.

- [#608](https://github.com/sQVe/tau/pull/608)
  [`7d198c4`](https://github.com/sQVe/tau/commit/7d198c4413aa742a393ef556bb3e316a0f39843e) Thanks
  [@sQVe](https://github.com/sQVe)! - The manager now names the file of a repository rule in a
  worker brief instead of restating the rule.

- [#321](https://github.com/sQVe/tau/pull/321)
  [`52c04e1`](https://github.com/sQVe/tau/commit/52c04e174174ee1ed7e5e096295af0d2de6195df) Thanks
  [@sQVe](https://github.com/sQVe)! - `pr` asks Codex for a review on each new PR it opens. Updates
  to an existing PR post no review request.

- [#496](https://github.com/sQVe/tau/pull/496)
  [`1db39d0`](https://github.com/sQVe/tau/commit/1db39d0a5a52f8b2e2452bec2ea16b04d5f051da) Thanks
  [@sQVe](https://github.com/sQVe)! - The `pr` skill now writes pull request bodies for a reviewer
  who knows the product but not the ticket or the code. The lead depends on the PR type, an optional
  list of up to four behaviors replaces lists of code parts, code names appear only when a reviewer
  must search for them, and a self-test before the preview checks the words and the claims.

- [#274](https://github.com/sQVe/tau/pull/274)
  [`69a5358`](https://github.com/sQVe/tau/commit/69a535825f0a03290dda9a8ea345518684246307) Thanks
  [@sQVe](https://github.com/sQVe)! - `pr_feedback` no longer posts a reply or PR comment twice in
  two cases. First, when `gh` fails or Pi stops it during a write, `posted.json` records the write
  as uncertain. A retry checks GitHub for a new comment with the same text, and posts the write only
  when GitHub does not have it. Second, `post` reads `posted.json` again after the confirm. When
  another session finished the same round during the confirm, `post` posts nothing and asks you to
  read again. Two sessions that post at the same moment can still both post.

- [#282](https://github.com/sQVe/tau/pull/282)
  [`3f16965`](https://github.com/sQVe/tau/commit/3f169654a9a9ae3e64de5cd79e75e4ceb088c0b4) Thanks
  [@sQVe](https://github.com/sQVe)! - `pr-feedback` gathers each round's threads, comments, viewer,
  author, head, checks, and failed-log excerpts with one read-only `codemode` script that calls the
  `pr_feedback` tool's `read` and `checks`. A read that fails or comes back incomplete is reported
  as a gap, never as "no comments" or as a passing check. The skill no longer reads the viewer, the
  checks, or check logs with separate `gh` commands.

- [#352](https://github.com/sQVe/tau/pull/352)
  [`e4ddf2b`](https://github.com/sQVe/tau/commit/e4ddf2b7559fe11c146fdadd76b6723cdef55303) Thanks
  [@sQVe](https://github.com/sQVe)! - The pr-feedback skill posts a PR comment outside a thread only
  for a person's question or a person's finding that it declined. It no longer replies to bot
  findings or to fixed findings there. The round's report still lists them.

- [#481](https://github.com/sQVe/tau/pull/481)
  [`cff00da`](https://github.com/sQVe/tau/commit/cff00dab1487aea84aab3a674834c75770d84807) Thanks
  [@sQVe](https://github.com/sQVe)! - `pr_feedback` `post` locks the round directory and records
  each write before it sends it, so two sessions that post the same round no longer send a write
  twice or drop each other's records.

  The shared file lock is now released even when storage fails, so a later post or full check is not
  blocked.

- [#301](https://github.com/sQVe/tau/pull/301)
  [`51748ab`](https://github.com/sQVe/tau/commit/51748abc24ebdafab35881c7ba16eb828a701f3e) Thanks
  [@sQVe](https://github.com/sQVe)! - `pr_feedback` checks the feedback directory again after the
  user confirms a post. If the directory became a symlink during confirmation, post refuses without
  GitHub writes or a `posted.json` file outside the checkout.

- [#356](https://github.com/sQVe/tau/pull/356)
  [`7124bd8`](https://github.com/sQVe/tau/commit/7124bd8df1857da8fedd15ec73d56ed8d6cbe537) Thanks
  [@sQVe](https://github.com/sQVe)! - The pr-feedback skill shows the exact `replies.json` shape.
  When `replies.json` has the wrong shape, the `post` error now ends with an example of the expected
  shape.

- [#618](https://github.com/sQVe/tau/pull/618)
  [`7e1b015`](https://github.com/sQVe/tau/commit/7e1b0153beccc89d02704493d11266bf154998cc) Thanks
  [@sQVe](https://github.com/sQVe)! - `pr_feedback read` checks `gh` auth first. It returns the PR's
  state, base and head branches, head repository and owner, fork fields, and `mergeable`, read again
  up to three times while it is `UNKNOWN`. It refuses when the PR is no longer open after one of
  those reads, and refuses with a read-again error when any other field changes during them.

  `pr_feedback checks` adds `trunkMatches` to each failing GitHub Actions check: the latest five
  trunk push runs of its workflow where a job with the same name failed, including cancelled runs.
  The trunk is the PR's base branch, or the optional `trunk` parameter for a stack. Without an
  explicit trunk, a base change during the checks read causes a read-again error. A trunk read that
  fails becomes a gap on the check. The pr-feedback skill uses these matches and `read`'s PR fields,
  and no longer runs `gh pr view`.

  A failed-log excerpt that cuts a long line now reports `omittedCharacters`, and every cut excerpt
  carries the command that reads the full log. Returned commands quote each argument a shell would
  split, such as a workflow name with a space.

- [#426](https://github.com/sQVe/tau/pull/426)
  [`8a5d741`](https://github.com/sQVe/tau/commit/8a5d741c62c4933f9cf5a138d7072bd23da6e167) Thanks
  [@sQVe](https://github.com/sQVe)! - A new test keeps each tool description within the authoring
  guide's budget, and each session's always-loaded prompt within a ceiling. The ceilings start at
  today's sizes, and tools over budget today are listed at their current size, so later changes can
  only shrink them.

- [#609](https://github.com/sQVe/tau/pull/609)
  [`e4d0c4e`](https://github.com/sQVe/tau/commit/e4d0c4e9cbc924416a4b5363a3a0e38ef12eaf3f) Thanks
  [@sQVe](https://github.com/sQVe)! - Agents call a failing check, test, or tool run unrelated or
  pre-existing only after they reproduce the same failure on the base or cite the log line that
  shows its cause. Until then they report it as unexplained, and the PR step keeps it as a required
  action. Agents read the whole failure output, not only its tail.

- [#623](https://github.com/sQVe/tau/pull/623)
  [`3a6712d`](https://github.com/sQVe/tau/commit/3a6712d9cc6f3db7badd7140585544a05be7bd92) Thanks
  [@sQVe](https://github.com/sQVe)! - The start-slice skill runs the prune-comments skill after the
  last worker and the mutation check, before code-quality and review. The pr skill runs it only on
  commits added after the review. The prune-comments skill launches no worker when the diff adds or
  changes no comment, keeps a comment that is the only content of a block, and lints the changed
  files before it commits.

- [#532](https://github.com/sQVe/tau/pull/532)
  [`9296701`](https://github.com/sQVe/tau/commit/9296701c0388769eff64547fe79ef889504aeb2a) Thanks
  [@sQVe](https://github.com/sQVe)! - `code_review` prepare now removes `refs/tau/review-captures/`
  refs that no capture needs, so `git gc` can drop the objects of old reviews. It removes a ref when
  no worktree holds its review directory, or when the directory has no `capture.json` and no write
  for a day. It keeps the ref of a completed capture while its review directory exists, and of every
  review that a fix capture compares against.

- [#370](https://github.com/sQVe/tau/pull/370)
  [`fd5d221`](https://github.com/sQVe/tau/commit/fd5d2213a3f53c8f3c6f9717c6c9c53d756ab29a) Thanks
  [@sQVe](https://github.com/sQVe)! - `full_check` now queues checks per repository instead of on
  the whole machine. A check no longer waits for a check of another repository. Checks of one
  repository, in different checkouts, still run one at a time. Pi sessions started before this
  update keep the old machine-wide lock until they restart.

- [#581](https://github.com/sQVe/tau/pull/581)
  [`827d0fb`](https://github.com/sQVe/tau/commit/827d0fb2aa3513d81c79dcb1e86ea7376cc0aa48) Thanks
  [@sQVe](https://github.com/sQVe)! - Code review evidence, freshness, PR reuse, PR chain coverage,
  and fix captures now refuse a `capture.json` that is a symlink or has another hard link. A fix
  capture's freshness check also checks the earlier review directory first. PR chain coverage still
  reports a missing or malformed record as unknown, but any other read failure now stops the check
  with an error.

- [#406](https://github.com/sQVe/tau/pull/406)
  [`5f78718`](https://github.com/sQVe/tau/commit/5f7871861be7d02939dff42da044ac1e5effed2c) Thanks
  [@sQVe](https://github.com/sQVe)! - A worker package source with a leading space before `npm:`,
  such as `" npm:foo"`, now resolves as a local path, as Pi does.

- [#558](https://github.com/sQVe/tau/pull/558)
  [`861985c`](https://github.com/sQVe/tau/commit/861985cc2981d1b3cf4da89d42551419490d63f3) Thanks
  [@sQVe](https://github.com/sQVe)! - Stop `code_review evidence` and `pr evidence` from writing
  `recheck.diff`. Only `code_review freshness` writes or removes that file, and one read-only
  inspection now serves PR and review evidence.

- [#407](https://github.com/sQVe/tau/pull/407)
  [`cf22c3e`](https://github.com/sQVe/tau/commit/cf22c3edd0573d719ef0b6096c05ae7afed5c25d) Thanks
  [@sQVe](https://github.com/sQVe)! - A worker package source such as `github:probe.ts`,
  `http:probe.ts`, or `https:probe.ts` now resolves as a local path, as Pi does. Before, a profile
  package that named the same file was installed a second time. Sources that start with `git:` or
  `http://`, `https://`, `ssh://`, or `git://` stay remote.

- [#437](https://github.com/sQVe/tau/pull/437)
  [`c0578ac`](https://github.com/sQVe/tau/commit/c0578ac1a452e448c35275f4895e2aa62b2b0942) Thanks
  [@sQVe](https://github.com/sQVe)! - The `fullCheck`, `qa`, and `reviews` sections of `tau.json`
  are now read the same way. `qa` and `reviews` now refuse an entry key for the current repository
  that is not `owner/name`, such as `"tau"`, as `fullCheck` already did. Entries for other
  repositories are still never read.

- [#546](https://github.com/sQVe/tau/pull/546)
  [`6e522a1`](https://github.com/sQVe/tau/commit/6e522a1a932257b7988609f2c1d4bfe411309501) Thanks
  [@sQVe](https://github.com/sQVe)! - The code review evidence read captures the saved target once,
  so the freshness decision and the evidence come from the same bytes.

- [#287](https://github.com/sQVe/tau/pull/287)
  [`bc91fd3`](https://github.com/sQVe/tau/commit/bc91fd3ab610987fc78b5efcc400297d356bc00c) Thanks
  [@sQVe](https://github.com/sQVe)! - Show confirmation messages in normal text color while keeping
  titles highlighted. This makes GitHub reply and Linear write confirmations easier to read in the
  terminal.

- [#320](https://github.com/sQVe/tau/pull/320)
  [`8acb650`](https://github.com/sQVe/tau/commit/8acb65068ae0b6d4b7db8c8a5ccbb4b6096af0bd) Thanks
  [@sQVe](https://github.com/sQVe)! - After a session restarts, a worker with a corrupt cleanup
  record no longer stops the other workers from being reattached.

- [#423](https://github.com/sQVe/tau/pull/423)
  [`fd58902`](https://github.com/sQVe/tau/commit/fd589029107ec7d868422c55b1f4fcdd10304aed) Thanks
  [@sQVe](https://github.com/sQVe)! - `tracker_draft` has a `record` action. It sets one field of a
  ticket's `draft.json`, keeps the other fields, and writes a version 2 record. The code-quality,
  code-review, and tracker skills call it instead of writing `draft.json` by hand.

- [#552](https://github.com/sQVe/tau/pull/552)
  [`3e3cb29`](https://github.com/sQVe/tau/commit/3e3cb29f91dea6d03661069974f1cc04253c7e64) Thanks
  [@sQVe](https://github.com/sQVe)! - `full_check` and `mutation_check` now share one recorded-check
  operation that reads the repository, reuses a passing record, takes the repository lock, runs the
  command, and saves the record, so each tool keeps only its own configuration, request validation,
  and verdict. When the origin remote names no owner/name repository, `mutation_check` now reports
  the same error as `full_check`: "This checkout has an origin remote that does not name an
  owner/name repository, so the mutation check has no lock to share with other checkouts of the
  repository."

- [#398](https://github.com/sQVe/tau/pull/398)
  [`c16aa8d`](https://github.com/sQVe/tau/commit/c16aa8dc52b8e0f732c41b44349b95fe78cf3fea) Thanks
  [@sQVe](https://github.com/sQVe)! - A worker launch or follow-up now refuses with "Run /reload,
  then launch again" when Tau's skill tool list changed on disk since the Pi session loaded it.
  Before, such a launch started a worker that stopped with "Worker profile tools are not
  registered", such as for `mutation_check` after an update.

- [#607](https://github.com/sQVe/tau/pull/607)
  [`ac512cf`](https://github.com/sQVe/tau/commit/ac512cf69ace02a8085d4bd381b43de0c2dbec86) Thanks
  [@sQVe](https://github.com/sQVe)! - Tau supports only Linux and macOS. The `os` field in
  `package.json` now lists `darwin` and `linux`, so package managers also refuse other systems, such
  as FreeBSD. Session resume registers its `SIGHUP` listener without a Windows guard.

- [#555](https://github.com/sQVe/tau/pull/555)
  [`8e84cfc`](https://github.com/sQVe/tau/commit/8e84cfc769e14e9a8cc8796277a559dbf520a3b3) Thanks
  [@sQVe](https://github.com/sQVe)! - `pr_feedback` post rejects a saved `posted.json` write whose
  kind contradicts its thread or text.

- [#462](https://github.com/sQVe/tau/pull/462)
  [`472d71d`](https://github.com/sQVe/tau/commit/472d71d8d598c53417ca61d1e930ebc8a84ce381) Thanks
  [@sQVe](https://github.com/sQVe)! - `run_tests` rejects a Vitest report that omits its counts,
  test results, or assertion statuses and keeps the raw report in diagnostics.

- [#268](https://github.com/sQVe/tau/pull/268)
  [`b1c62d1`](https://github.com/sQVe/tau/commit/b1c62d11299127af05d6180419797a5f9c5a5d5e) Thanks
  [@sQVe](https://github.com/sQVe)! - After a review of your own branch or PR, `code-review`, `pr`,
  and `start-slice` fix the supported, in-scope findings with `triage-findings` without asking. They
  still ask about findings that change scope, product behavior, or policy. Someone else's PR and a
  read-only review stay review-only. `pr` fixes the in-scope causes of failing checks, accepts
  checked fixes without asking for another review, and rebases a branch locally with a notice. A
  force-push still needs preview approval. `code-review` retries a worker once after a launch that
  failed before any model call. Worktree, handover, slice, and start-slice ask fewer questions when
  an approved task, ticket, or earlier agreement already answers them.

- [#568](https://github.com/sQVe/tau/pull/568)
  [`89c3f5d`](https://github.com/sQVe/tau/commit/89c3f5d497efdc89f72c227710062a4297b36070) Thanks
  [@sQVe](https://github.com/sQVe)! - Tau no longer uses or installs herdr. Start Pi in an `hc`
  terminal before launching workers.

- [#531](https://github.com/sQVe/tau/pull/531)
  [`57afd6d`](https://github.com/sQVe/tau/commit/57afd6d4a878502f791ae09cb74aef14babcd72f) Thanks
  [@sQVe](https://github.com/sQVe)! - Remove repeated rules from the manager prompt, the instruction
  sets, the worker profiles, and the skill rules, and stop sending manager-only lines to workers.

- [#305](https://github.com/sQVe/tau/pull/305)
  [`c48589a`](https://github.com/sQVe/tau/commit/c48589afd8835882713908caaca55194f8ad8da3) Thanks
  [@sQVe](https://github.com/sQVe)! - Remove unused internal modules and a duplicate nested
  `ask_user_question` guard. The subagents and worker hooks still refuse nested control calls.
  Behavior is unchanged.

- [#309](https://github.com/sQVe/tau/pull/309)
  [`c628b6c`](https://github.com/sQVe/tau/commit/c628b6c1e17f630a6e569f1c67590ef92261cd1a) Thanks
  [@sQVe](https://github.com/sQVe)! - Remove unused launch, identity, and test setup paths from the
  subagents lifecycle without changing behavior.

- [#308](https://github.com/sQVe/tau/pull/308)
  [`b2af76b`](https://github.com/sQVe/tau/commit/b2af76b04197dcb7ff4b0c3c952f4952338f80f4) Thanks
  [@sQVe](https://github.com/sQVe)! - Simplify subagents widget rendering while keeping stopped
  counts, model labels, and narrow layouts unchanged.

- [#542](https://github.com/sQVe/tau/pull/542)
  [`794a248`](https://github.com/sQVe/tau/commit/794a24896c3b5a605df62c5ee1651031e40bc921) Thanks
  [@sQVe](https://github.com/sQVe)! - Tau's question and confirm dialogs report the terminal program
  status `blocked` while they are open, and `working` after they close, including when they fail.

- [#290](https://github.com/sQVe/tau/pull/290)
  [`94033f1`](https://github.com/sQVe/tau/commit/94033f12f0fe5e4deb970bb0c1c3d2c22b936b0c) Thanks
  [@sQVe](https://github.com/sQVe)! - The `subagent_report` tool now names the required summary
  headings in its schema: `## Changes`, `## Evidence`, `## Decisions`, and `## Concerns`. Workers
  see them before their first report, so fewer reports are refused for missing headings.

- [#461](https://github.com/sQVe/tau/pull/461)
  [`b896bd9`](https://github.com/sQVe/tau/commit/b896bd9bd76ca4a756acbf4d54f05bf9e4e37509) Thanks
  [@sQVe](https://github.com/sQVe)! - `tracker_evidence` reports a gap when the Linear search has
  more results than one page. It keeps the candidates from the first page and names the search in
  the gap.

- [#598](https://github.com/sQVe/tau/pull/598)
  [`e6033dd`](https://github.com/sQVe/tau/commit/e6033dda883d879a98518bd1e453f313c8b17cbf) Thanks
  [@sQVe](https://github.com/sQVe)! - The `subagent` launch and follow-up results name the worker's
  `model` and a `modelReason`. The reason says why that model was chosen: an explicit launch model,
  a route label, a fallback to the profile model, or a follow-up that keeps its source model.

- [#588](https://github.com/sQVe/tau/pull/588)
  [`53189da`](https://github.com/sQVe/tau/commit/53189da977723cfa91e9d865b1d7a30bd879f63e) Thanks
  [@sQVe](https://github.com/sQVe)! - Reopen the Pi session of an hc terminal after a reboot,
  logout, or core crash.

- [#604](https://github.com/sQVe/tau/pull/604)
  [`8a3b14b`](https://github.com/sQVe/tau/commit/8a3b14b80d854e7f76b49b0e5360d274f4d844dc) Thanks
  [@sQVe](https://github.com/sQVe)! - The retrospective skill no longer asks where to send the
  report before it investigates. It shows the checked report first, then asks whether to send it.
  The user can read the report and send nothing. Only a send asks for the recipient manager.

- [#619](https://github.com/sQVe/tau/pull/619)
  [`34420b5`](https://github.com/sQVe/tau/commit/34420b5be1baa135976b06cfee9a3fd5530ec231) Thanks
  [@sQVe](https://github.com/sQVe)! - Inside a slice, the manager no longer reviews each finished
  agent ticket. It reviews one only when a later ticket builds on a contract it changes. start-slice
  reviews the whole slice once and sends its findings to one fix round. Every review now gets at
  most one fix review, and findings left after it go to the user.

- [#478](https://github.com/sQVe/tau/pull/478)
  [`975ed6b`](https://github.com/sQVe/tau/commit/975ed6be05340f9ae589cf78423ed4c5f0eb4a51) Thanks
  [@sQVe](https://github.com/sQVe)! - `pr` `reviewBots` fails with an error when the head commit's
  committer date or a comment's `createdAt` is not a date, instead of asking for another review.

- [#517](https://github.com/sQVe/tau/pull/517)
  [`096041e`](https://github.com/sQVe/tau/commit/096041ea19ab9d63d03fc5f50e3db97b339d2516) Thanks
  [@sQVe](https://github.com/sQVe)! - A complete range or working tree review capture now records
  its endpoint: the Git tree a commit of the reviewed content would have, and the tree it started
  from. The capture checks that the change between the two trees is the change its saved patch
  shows, and keeps both trees with a ref under `refs/tau/review-captures/`. Other captures record
  why they have no complete endpoint. A read of a capture whose endpoint trees are gone reports it
  as missing, and one whose trees no longer match the saved patch reports it as altered.

- [#537](https://github.com/sQVe/tau/pull/537)
  [`253b7c4`](https://github.com/sQVe/tau/commit/253b7c4ebfe9a0d93bc6f540b6fa03f5c8c0e36a) Thanks
  [@sQVe](https://github.com/sQVe)! - Review capture, freshness, evidence, and PR reuse now check
  their review directory and read the saved recapture through the review capture module. Results for
  valid requests and saved review records are unchanged. When a capture request has both an invalid
  directory and a missing target, the missing-target error now appears first.

- [#508](https://github.com/sQVe/tau/pull/508)
  [`6a2f45b`](https://github.com/sQVe/tau/commit/6a2f45b45dc66d0069dde365643c3c46c1b94355) Thanks
  [@sQVe](https://github.com/sQVe)! - `code_review` capture publishes a complete generation. It
  saves the original patch and input under `capture/` in the review directory, writes `capture.json`
  last, refuses a directory that another capture claimed, and returns `identity`, the Git blob hash
  of `capture.json`.

- [#357](https://github.com/sQVe/tau/pull/357)
  [`52d23ca`](https://github.com/sQVe/tau/commit/52d23ca783a718901e3191909e1c3e89f762da3d) Thanks
  [@sQVe](https://github.com/sQVe)! - `code_review` `capture` no longer reads a file through a
  parent directory that links outside the repository, and no longer fails on an untracked link to a
  directory. Both paths are reported as `unreadable` gaps, and their contents never reach
  `input.md`.

- [#526](https://github.com/sQVe/tau/pull/526)
  [`c432a22`](https://github.com/sQVe/tau/commit/c432a22af7a2b7c1b4fe5b9dd53889395bfcc343) Thanks
  [@sQVe](https://github.com/sQVe)! - The `pr` tool has a read-only `coverage` action. It checks
  whether a chain of saved code reviews, with their fix captures, covers the diff from the merge
  base to HEAD. `evidence` reports the same result as `coverage` when it gets a `chain`.

- [#533](https://github.com/sQVe/tau/pull/533)
  [`df9f856`](https://github.com/sQVe/tau/commit/df9f856ae7f9180a7b488aef866c522b4e4c8633) Thanks
  [@sQVe](https://github.com/sQVe)! - The `code-review` skill now records each review's capture
  identity and the predecessor of a fix review in its report, so a fix can name the review it
  follows. The `pr` skill selects a chain of saved reviews, root first, and reads its coverage. With
  full coverage, it accepts the reviewed content without a new full review. It still reads each
  link's report and judges each fix's scope before it recommends a draft or ready status. A chain it
  cannot verify falls back to manual assessment.

- [#524](https://github.com/sQVe/tau/pull/524)
  [`17bbb0c`](https://github.com/sQVe/tau/commit/17bbb0cf17f498ddc71ca3ee044924e66743b08f) Thanks
  [@sQVe](https://github.com/sQVe)! - A `code_review` fix capture can name an earlier fix capture
  with a complete endpoint. The new capture shows only the change since that fix capture and records
  its own endpoint, so another fix capture can follow it.

- [#606](https://github.com/sQVe/tau/pull/606)
  [`82aa9ed`](https://github.com/sQVe/tau/commit/82aa9edd69a85c68ab9b5fe8b719232c1834db06) Thanks
  [@sQVe](https://github.com/sQVe)! - The manager now reviews its own large or policy edits with a
  fast `code-review`, and keeps acceptance criteria to the scope of the request. The code-review
  reviewer now reports behavior that a rewritten test no longer checks.

- [#414](https://github.com/sQVe/tau/pull/414)
  [`7007d05`](https://github.com/sQVe/tau/commit/7007d053b2db1f0a7613dc36d60dbeebc4795b37) Thanks
  [@sQVe](https://github.com/sQVe)! - Roll back a failed `code_review` capture, so a retry works,
  and write `capture.json` and the draft review records through a temporary file, so a failed write
  never leaves a cut-off record.

- [#585](https://github.com/sQVe/tau/pull/585)
  [`7352c14`](https://github.com/sQVe/tau/commit/7352c14c467d6a93153b688237fdc0cf1e214bbb) Thanks
  [@sQVe](https://github.com/sQVe)! - The manager reviews a finished worker change with the
  `code-review` skill in fast mode, and reviews fixes with its fix review, so each review is
  captured and the rounds form a chain the `pr` tool can match. The pr skill assesses saved review
  evidence that cannot form a chain without asking, and asks only when that assessment cannot
  establish coverage.

- [#298](https://github.com/sQVe/tau/pull/298)
  [`39289c4`](https://github.com/sQVe/tau/commit/39289c449a4581603e23e888ec493a32d1106fe5) Thanks
  [@sQVe](https://github.com/sQVe)! - Fix `run_tests` reporting input freshness as `unknown` on
  every run in Pi. Input hashing used a `glob` option that the Bun runtime in Pi rejects. Results
  now report `fresh` or `stale` again. When hashing fails, the result keeps the reason in
  `inputs.error`.

- [#500](https://github.com/sQVe/tau/pull/500)
  [`f07f152`](https://github.com/sQVe/tau/commit/f07f1525a94afe2356279337dfb8e33bb2ad6e47) Thanks
  [@sQVe](https://github.com/sQVe)! - TDD now counts dot files and dot folders that match your TDD
  globs as inputs. Before, an edit to a hidden file such as `.hidden.ts` in `src` after a passing
  run did not mark the results stale. Default excluded folders, such as `.git`, are still skipped.

- [#644](https://github.com/sQVe/tau/pull/644)
  [`e6dcea3`](https://github.com/sQVe/tau/commit/e6dcea3c55e157bd712d3d7cabdc5eb5264fb4b7) Thanks
  [@sQVe](https://github.com/sQVe)! - `run_tests` with the Vitest runner reports test results when
  the project's Vitest config gives its `json` reporter its own `outputFile`. Tau now writes its
  report through its own reporter, and the project's report file is still written.

- [#500](https://github.com/sQVe/tau/pull/500)
  [`f07f152`](https://github.com/sQVe/tau/commit/f07f1525a94afe2356279337dfb8e33bb2ad6e47) Thanks
  [@sQVe](https://github.com/sQVe)! - `run_tests` reports input freshness as `unknown`, with the
  path in the error, when it cannot read a directory or a symlinked directory among its inputs. It
  used to skip the directory and report `fresh`.

- [#593](https://github.com/sQVe/tau/pull/593)
  [`0978c74`](https://github.com/sQVe/tau/commit/0978c742ba45ba16e09b0a11bdc991057b7b73b3) Thanks
  [@sQVe](https://github.com/sQVe)! - The TDD runner sits behind a runner object and a static
  lookup. The Vitest runner owns its defaults, configuration globs, timeouts, and test-name format,
  and `defaultSpawn` starts any executable.

  Diagnostics record the report path and format of each run, and one record per stage of the run.
  The TDD status renders each config value by its type.

- [#605](https://github.com/sQVe/tau/pull/605)
  [`327128d`](https://github.com/sQVe/tau/commit/327128db52b2bcac581fe36e6dad559cdeb8dab5) Thanks
  [@sQVe](https://github.com/sQVe)! - Rust test results now carry an attribution. The nextest runner
  parses `cargo nextest list` JSON and `cargo metadata`, reads each binary's dep-info file, and
  scopes a focused run to the binaries that contain the requested files. A result is exact when its
  binary's dep-info lists exactly one requested file, ambiguous when it lists several or when the
  same test name is in two binaries, and unknown when it lists no requested file or has no dep-info.
  The binary may be built from other files too, so another file in the same binary can match. Only
  an exact result can establish RED. A missing dep-info file makes a binary's results unknown, never
  no-tests-collected. Crates without a library target now run.

- [#306](https://github.com/sQVe/tau/pull/306)
  [`43135cf`](https://github.com/sQVe/tau/commit/43135cfb63b121201d1db51ff23cda0a2be706ac) Thanks
  [@sQVe](https://github.com/sQVe)! - Hash the review bytes that PR reuse compares, so a concurrent
  replacement of `recheck.diff` cannot approve unreviewed changes.

- [#307](https://github.com/sQVe/tau/pull/307)
  [`79c46aa`](https://github.com/sQVe/tau/commit/79c46aa7f519fb6b9ec87b15e81ae6121068b763) Thanks
  [@sQVe](https://github.com/sQVe)! - Start-slice and handover prepare their scratch directories
  through tested tools instead of shell instructions. They refuse linked paths that could change
  files outside the checkout. Handover also supports preparation from a bare repository root.

- [#459](https://github.com/sQVe/tau/pull/459)
  [`969bdf4`](https://github.com/sQVe/tau/commit/969bdf4aec52ff089dbfc139e025abd7cec94031) Thanks
  [@sQVe](https://github.com/sQVe)! - An unpushed branch in a checkout with one Git remote now uses
  that remote when it has no push target or remote-tracking ref. Pull request and stack resolution
  share the rule, so both work in a single-remote checkout. Explicit and configured push targets
  still take precedence.

- [#597](https://github.com/sQVe/tau/pull/597)
  [`447f43f`](https://github.com/sQVe/tau/commit/447f43f6b155548a710f9aaf2485661d98d1d5c5) Thanks
  [@sQVe](https://github.com/sQVe)! - A repository selects its TDD runner with `tdd.runner`. A
  config layer that changes the runner starts from that runner's built-in defaults, so another
  runner's globs do not carry over. An unknown runner name fails config loading and names the known
  runners. With no `runner` set, the loaded config and behavior stay the same, and the selected
  runner validates `verificationArgv`.

- [#443](https://github.com/sQVe/tau/pull/443)
  [`da0117f`](https://github.com/sQVe/tau/commit/da0117ff08a80a23421d91b464f222209e3f01fc) Thanks
  [@sQVe](https://github.com/sQVe)! - `full_check` and `mutation_check` now save a record for a
  failing run too. The record has a new version with a `passed` field. A saved log is reused only
  when the newest record for the state passed with the same command. Records saved by earlier
  versions are not reused, so the first check on each state runs again.

  The `pr` tool's `evidence` action now returns `fullCheck`, read from the saved record of the
  `full_check` run, as passed, failed, missing, or malformed. The pr skill no longer writes header
  lines into the full check log.

- [#497](https://github.com/sQVe/tau/pull/497)
  [`b5747a1`](https://github.com/sQVe/tau/commit/b5747a1611f584d589a751d2875158ef4856073d) Thanks
  [@sQVe](https://github.com/sQVe)! - `stack`, `pr_feedback`, and `pr` now run gh through the shared
  GitHub module, which owns the non-throwing gh run, the checked JSON read, and the 100-result guard
  for `gh pr list`.

- [#557](https://github.com/sQVe/tau/pull/557)
  [`9bb8307`](https://github.com/sQVe/tau/commit/9bb83075ca974553feac0b38230266660e0d98ed) Thanks
  [@sQVe](https://github.com/sQVe)! - `slice` `apply` and `start_slice` `apply` share one
  partial-apply runner. A failed or aborted step now returns an error tool result whose `details`
  hold `status`, `error`, `directory`, `applied`, `notApplied`, and `created`, instead of only a
  thrown message.

- [#434](https://github.com/sQVe/tau/pull/434)
  [`4fb38e9`](https://github.com/sQVe/tau/commit/4fb38e9d2072130057917c2e181ade6425b2af47) Thanks
  [@sQVe](https://github.com/sQVe)! - Review capture and draft review records are read and written
  through a shared record module. The collected review and review manifest files now end with a
  newline. Worker records use its synchronous publish and bounded read.

- [#448](https://github.com/sQVe/tau/pull/448)
  [`9ebce56`](https://github.com/sQVe/tau/commit/9ebce5648bb010cd8e4eecac0cea5d4acd87795f) Thanks
  [@sQVe](https://github.com/sQVe)! - The structure criteria and the comparison with existing
  patterns now live in `structure-criteria.md`, with plan questions. The quality lens tells the
  manager to paste that file into each worker task.

- [#453](https://github.com/sQVe/tau/pull/453)
  [`603f469`](https://github.com/sQVe/tau/commit/603f469d5a25b129726291ac2fa3d69788f7e8e2) Thanks
  [@sQVe](https://github.com/sQVe)! - Tests create temporary directories and temporary `tau.json`
  setups through shared helpers in `tests/`. Users see no change.

- [#504](https://github.com/sQVe/tau/pull/504)
  [`aecb617`](https://github.com/sQVe/tau/commit/aecb617fcf59443d0244ffc0d0550f40bf1ddb90) Thanks
  [@sQVe](https://github.com/sQVe)! - No behavior change. The test suite runs its Git calls through
  one shared helper in `tests/gitRepository.ts`, and fakes Git on `PATH` through one shared command
  shim in `tests/commandShimFake.ts`.

- [#318](https://github.com/sQVe/tau/pull/318)
  [`0a5409a`](https://github.com/sQVe/tau/commit/0a5409acc689ad74124ddb1b28dcb9645ca7dd3f) Thanks
  [@sQVe](https://github.com/sQVe)! - Share command execution for GitHub and Linear while keeping
  their existing failure messages. Slice pull request reads now include the full GitHub command in
  errors, limit invalid JSON previews to 200 characters, and name invalid schema fields instead of
  printing the full output.

- [#318](https://github.com/sQVe/tau/pull/318)
  [`0a5409a`](https://github.com/sQVe/tau/commit/0a5409acc689ad74124ddb1b28dcb9645ca7dd3f) Thanks
  [@sQVe](https://github.com/sQVe)! - Share the record guard across config readers and snippet
  previews without changing validation.

- [#318](https://github.com/sQVe/tau/pull/318)
  [`0a5409a`](https://github.com/sQVe/tau/commit/0a5409acc689ad74124ddb1b28dcb9645ca7dd3f) Thanks
  [@sQVe](https://github.com/sQVe)! - Share schema diagnostics across GitHub output and saved
  records without changing error messages.

- [#586](https://github.com/sQVe/tau/pull/586)
  [`e4f7904`](https://github.com/sQVe/tau/commit/e4f790461312a3f7b2729271a01efa3ae672f421) Thanks
  [@sQVe](https://github.com/sQVe)! - The tracker and start-slice skills are shorter and keep the
  same rules. The rule to ask only with `ask_user_question` while following a skill now lives once
  in the workflow instructions, instead of in each skill.

- [#429](https://github.com/sQVe/tau/pull/429)
  [`f678f5b`](https://github.com/sQVe/tau/commit/f678f5b0a7125ad62139bfc1822980f3adfd0cff) Thanks
  [@sQVe](https://github.com/sQVe)! - A `subagent` call now shows the profile in its title, such as
  "Launch reviewer", instead of "Launch worker". The detail line shows only the first line of the
  task.

- [#452](https://github.com/sQVe/tau/pull/452)
  [`94776ec`](https://github.com/sQVe/tau/commit/94776ec33d2538db2a374e4d47740f17a88d9648) Thanks
  [@sQVe](https://github.com/sQVe)! - The review capture module now has two public files. Other
  modules import its capture, record, and directory API from its entry.

- [#304](https://github.com/sQVe/tau/pull/304)
  [`1e9d96d`](https://github.com/sQVe/tau/commit/1e9d96dd1cc5c00218037a8fb821038aba0b1f3b) Thanks
  [@sQVe](https://github.com/sQVe)! - Simplify `pr_feedback` internal types and helpers without
  changing tool output.

- [#319](https://github.com/sQVe/tau/pull/319)
  [`712a9ba`](https://github.com/sQVe/tau/commit/712a9bac121814b63c03a19e64d79d63d6f41f90) Thanks
  [@sQVe](https://github.com/sQVe)! - `run_tests` details for a compile error no longer include the
  full stdout and stderr. The output stays in the saved diagnostics files.

- [#307](https://github.com/sQVe/tau/pull/307)
  [`79c46aa`](https://github.com/sQVe/tau/commit/79c46aa7f519fb6b9ec87b15e81ae6121068b763) Thanks
  [@sQVe](https://github.com/sQVe)! - `update-branch` requires all of your workers in the worktree
  to be stopped before starting or continuing a standalone rebase. `pr-feedback` leaves approval of
  writes to people to the tool's confirmation. It asks about all drafts separately only in author
  mode on a PR the viewer did not write.

- [#296](https://github.com/sQVe/tau/pull/296)
  [`e7f621d`](https://github.com/sQVe/tau/commit/e7f621d59b275fea8f8fae7683c4a7a2279612b0) Thanks
  [@sQVe](https://github.com/sQVe)! - Managers can call every skill tool directly or from codemode
  on their first request, without a skill command or read. Workers get the tools for their loaded
  skills from startup. Steps that need the user's confirmation refuse worker sessions without
  changing remote state or local records.

- [#483](https://github.com/sQVe/tau/pull/483)
  [`baa1f9d`](https://github.com/sQVe/tau/commit/baa1f9dad09247ae866d37e9693489ee53f2c214) Thanks
  [@sQVe](https://github.com/sQVe)! - `slice` `apply` asks you to confirm before it writes to a
  container or slice that another person owns or whose owner is unknown. It lists the tickets and
  each write. When you decline, when no user can answer, or in a worker, it writes nothing and
  returns `status: declined`. Creating tickets and changing your own tickets still apply without a
  prompt.

- [#355](https://github.com/sQVe/tau/pull/355)
  [`74a8f5c`](https://github.com/sQVe/tau/commit/74a8f5cab3b34d85a3b50606bdc50d0f9eecd764) Thanks
  [@sQVe](https://github.com/sQVe)! - `slice` `apply` no longer stops when a plan removes a
  blocked-by relation. It passes `--yes` to `linear issue relation delete`, which otherwise asks for
  confirmation and fails.

- [#335](https://github.com/sQVe/tau/pull/335)
  [`1a4bef6`](https://github.com/sQVe/tau/commit/1a4bef66ce705f1e3c6a0483e4e0463f8862fbae) Thanks
  [@sQVe](https://github.com/sQVe)! - The `slice` tool now works in a bare repository root, as
  `handover` does. `prepare` creates the draft in `<root>/.tau/slices/<id>`, and `read` and `apply`
  accept that directory.

- [#276](https://github.com/sQVe/tau/pull/276)
  [`d7f1195`](https://github.com/sQVe/tau/commit/d7f1195af5eff90ae02815f6014217ac9b6b4bea) Thanks
  [@sQVe](https://github.com/sQVe)! - The `slice` tool's confirm now lists each slice order move,
  such as `Move ME-123 into plan order`, instead of one "Fix the slice order" step. The tool creates
  each new slice at its plan position and makes only the moves it listed. The step that creates a
  container names its project. The slice skill links a preview template for the layout tree.

- [#302](https://github.com/sQVe/tau/pull/302)
  [`491b5b9`](https://github.com/sQVe/tau/commit/491b5b9dd064ebf716ed7d46a0a1a0e8fe4ffade) Thanks
  [@sQVe](https://github.com/sQVe)! - The slice tool no longer lists agent tickets or other-team
  children as dropped slices.

- [#301](https://github.com/sQVe/tau/pull/301)
  [`51748ab`](https://github.com/sQVe/tau/commit/51748abc24ebdafab35881c7ba16eb828a701f3e) Thanks
  [@sQVe](https://github.com/sQVe)! - `slice` checks draft directory and file links again after
  confirmation. Apply refuses a draft swapped for a symlink while the user answers, before writing
  to Linear or saving identifiers.

- [#480](https://github.com/sQVe/tau/pull/480)
  [`cb711c8`](https://github.com/sQVe/tau/commit/cb711c832910c228804ed0239a99248856c37093) Thanks
  [@sQVe](https://github.com/sQVe)! - `slice` refuses to read or apply when Linear returns more than
  one page of a container's children, attachments, or relations. Before, it planned writes from the
  first page only, so it could create a slice that already existed on a later page.

- [#479](https://github.com/sQVe/tau/pull/479)
  [`be25351`](https://github.com/sQVe/tau/commit/be253510eee622c42dab335f824227dc94021cc3) Thanks
  [@sQVe](https://github.com/sQVe)! - `slice` `apply` repairs the sort order only of slices the
  Linear viewer owns: the ones assigned to the viewer, or unassigned ones the viewer created. When a
  repair would move another person's slice, apply skips it and returns `orderInPlace: false`.

- [#330](https://github.com/sQVe/tau/pull/330)
  [`83f332c`](https://github.com/sQVe/tau/commit/83f332c0f564b02fa65faef66522a1bd5728c49b) Thanks
  [@sQVe](https://github.com/sQVe)! - `slice` `read` no longer lists description updates when Linear
  saved a body's `- ` list items as `* `. List markers inside fenced code blocks still count as a
  change. After its writes, `slice` `apply` reads the container again and moves an open slice back
  into plan order when Linear left it out of order. The confirm lists this repair, and
  `orderInPlace` comes from a fresh read.

- [#486](https://github.com/sQVe/tau/pull/486)
  [`c4f26e8`](https://github.com/sQVe/tau/commit/c4f26e809212998369dc6142433db5acf946eb5d) Thanks
  [@sQVe](https://github.com/sQVe)! - `pnpm smoke:pi` no longer writes to a Git repository selected
  by `GIT_DIR` or `GIT_INDEX_FILE` in the caller's environment, and Pi gets the same Git
  environment.

- [#580](https://github.com/sQVe/tau/pull/580)
  [`7a8a65c`](https://github.com/sQVe/tau/commit/7a8a65cf465143af6da5f047ba8445af9f407f2b) Thanks
  [@sQVe](https://github.com/sQVe)! - The codemode budget code is split into options, output
  segments, and output cuts. Behavior does not change.

- [#553](https://github.com/sQVe/tau/pull/553)
  [`592fdad`](https://github.com/sQVe/tau/commit/592fdadbeb62221c82d558e37dfb8db46bb973eb) Thanks
  [@sQVe](https://github.com/sQVe)! - `run_tests` no longer cuts a surrogate pair, such as an emoji,
  in half when it cuts a long failure message after 300 characters and adds an ellipsis.

- [#367](https://github.com/sQVe/tau/pull/367)
  [`c8e1fa0`](https://github.com/sQVe/tau/commit/c8e1fa0a1ee1c32ea4acec29b8e541c1f2f34853) Thanks
  [@sQVe](https://github.com/sQVe)! - The stack check now reports tracked stacks from `gh stack`
  v0.1.1 and v0.2.1. It no longer reports unknown because the `gh stack view --json` output has no
  `head` field.

- [#360](https://github.com/sQVe/tau/pull/360)
  [`c821dd4`](https://github.com/sQVe/tau/commit/c821dd42e4de93d01804445ad5bdc12120ba3211) Thanks
  [@sQVe](https://github.com/sQVe)! - The new read-only `stack` tool decides the stack check, the
  remote-history check before a push, and the blocker-chain parent for `start-slice`. A failed or
  malformed read gives unknown or a stop, never a guess. The `stack`, `start-slice`,
  `update-branch`, and `pr` skills call it instead of reading `gh stack` exit codes, GitHub pull
  request lists, and `git cherry` output themselves.

- [#279](https://github.com/sQVe/tau/pull/279)
  [`83f23f6`](https://github.com/sQVe/tau/commit/83f23f657efeb0dc2b1b12d92be4d29d59b9097e) Thanks
  [@sQVe](https://github.com/sQVe)! - The `stack` skill now switches branches, restacks, or syncs
  only when every one of the manager's workers in the worktree has stopped, as well as on a clean
  tree. `start-slice` checks the same before it switches to the slice branch. A branch change under
  a live worker moved the files it was editing.

- [#525](https://github.com/sQVe/tau/pull/525)
  [`1a46918`](https://github.com/sQVe/tau/commit/1a46918ff5726700193fd2fe8b9f17a7516ace5d) Thanks
  [@sQVe](https://github.com/sQVe)! - The start-slice skill no longer asks whether to run
  code-quality. It runs code-quality when the slice diff changes at least 100 lines of source code,
  and skips it for docs, config, or test only diffs and for mechanical changes such as renames. It
  tells the user "ran code-quality" or "skipped: <reason>", and the user can still ask for a run
  after a skip.

- [#484](https://github.com/sQVe/tau/pull/484)
  [`9aacba0`](https://github.com/sQVe/tau/commit/9aacba079e096603b049d83f768c9001d33946f8) Thanks
  [@sQVe](https://github.com/sQVe)! - `start-slice` no longer drops local edits to an agent ticket's
  body file when it starts again on a slice. It restores a missing body file from Linear. When a
  body file differs from Linear, it asks which version to keep, and the `start_slice` tool sends a
  kept local edit to Linear.

- [#627](https://github.com/sQVe/tau/pull/627)
  [`c52e479`](https://github.com/sQVe/tau/commit/c52e479395af85d370cbc0965c6d9e7bcfb6dd99) Thanks
  [@sQVe](https://github.com/sQVe)! - Let `start_slice read` pick a ready slice from its order,
  dependencies, and linked pull requests. Let `start_slice apply` move the slice to In Progress
  before writing agent tickets. The read lists the move, and apply asks for confirmation when the
  viewer does not own the slice.

- [#495](https://github.com/sQVe/tau/pull/495)
  [`6ad91ef`](https://github.com/sQVe/tau/commit/6ad91efc723f8096fa1becec6f38e20d01484aa6) Thanks
  [@sQVe](https://github.com/sQVe)! - The start-slice skill now answers the structure criteria's
  plan questions for each slice's files, records the answers in each agent ticket's `## Files`
  section, and gives each ticket scout the same questions.

- [#376](https://github.com/sQVe/tau/pull/376)
  [`e9c712b`](https://github.com/sQVe/tau/commit/e9c712b14277756c34e341b1d9481a88dad3cbd9) Thanks
  [@sQVe](https://github.com/sQVe)! - The start-slice skill now updates an existing agent ticket in
  Linear when a retry changes its body file. Before, the worker got the new body while Linear and
  the slice audit kept the old one.

- [#415](https://github.com/sQVe/tau/pull/415)
  [`9dbe646`](https://github.com/sQVe/tau/commit/9dbe64698d57abeb0f80910b6a4f6115b3072231) Thanks
  [@sQVe](https://github.com/sQVe)! - The `code-review` and `tdd` skills state each rule once and
  leave reviewer conduct to the reviewer profile. The checker rules move into the `code-review`
  review assignment, whose shared rules are now under a `## Common` heading that other skills can
  link.

- [#471](https://github.com/sQVe/tau/pull/471)
  [`8b98dc8`](https://github.com/sQVe/tau/commit/8b98dc8c3d0678c102b62073a2ceb56b574a4ada) Thanks
  [@sQVe](https://github.com/sQVe)! - A session that waits on a tool uses far less CPU. Tau removes
  the spinner from Pi's loaders, so each loader shows only its message instead of redrawing the
  screen on every spinner frame. When the editor border has room only for the indicator, it shows a
  still dot. The status bar reuses its session cost and context usage between frames, and its cost
  now includes Pi's cache-warming usage. The subagent widget reuses its lines within the same second
  and width.

- [#300](https://github.com/sQVe/tau/pull/300)
  [`463e5c2`](https://github.com/sQVe/tau/commit/463e5c2f8c747cd07f4d950d0d70d6d2a4e2aa7a) Thanks
  [@sQVe](https://github.com/sQVe)! - Show the statusbar dirty marker for the session's repository
  when Pi inherits `GIT_DIR` or `GIT_INDEX_FILE`.

- [#369](https://github.com/sQVe/tau/pull/369)
  [`a242c01`](https://github.com/sQVe/tau/commit/a242c016944b9a5de4625de6187566f30001d14c) Thanks
  [@sQVe](https://github.com/sQVe)! - `full_check` now stops a check whose log gets no new output
  for 2 minutes. It ends the command's process group and returns a failed result that says the check
  went silent and names the log. A hung check no longer holds the machine-wide full check lock
  forever.

- [#319](https://github.com/sQVe/tau/pull/319)
  [`712a9ba`](https://github.com/sQVe/tau/commit/712a9bac121814b63c03a19e64d79d63d6f41f90) Thanks
  [@sQVe](https://github.com/sQVe)! - A finished `run_tests` run no longer reacts when its abort
  signal fires later. Before, it sent `SIGKILL` to the run's old process group.

- [#551](https://github.com/sQVe/tau/pull/551)
  [`9c969f6`](https://github.com/sQVe/tau/commit/9c969f6cb692732ea040b4203bb306ae319c7beb) Thanks
  [@sQVe](https://github.com/sQVe)! - TDD test and production globs now match through minimatch.
  Each config compiles its glob rules once instead of on every classified edit. A `?` in a glob now
  also matches one emoji or another character outside the Basic Multilingual Plane.

- [#489](https://github.com/sQVe/tau/pull/489)
  [`eff62f8`](https://github.com/sQVe/tau/commit/eff62f85471dced02ee7fc1939e1487484b41d90) Thanks
  [@sQVe](https://github.com/sQVe)! - `run_tests` refuses a test file under an excluded TDD
  directory, such as `generated/` with `excludedGlobs: ["generated"]`, because freshness checks
  never hash that directory. An edit through a symlinked folder that points outside the project now
  gives the stale-test hint.

- [#556](https://github.com/sQVe/tau/pull/556)
  [`c4c00b7`](https://github.com/sQVe/tau/commit/c4c00b7af948a36c9583c636b71ee978f02672a7) Thanks
  [@sQVe](https://github.com/sQVe)! - TDD hints no longer go missing after a session reset that
  happens while an edit is being checked. A test run that went stale now stays stale until the next
  run, even when reading its inputs fails for a while.

- [#600](https://github.com/sQVe/tau/pull/600)
  [`ea0b594`](https://github.com/sQVe/tau/commit/ea0b59444c7598c6a201dd09605ba0fb2a235577) Thanks
  [@sQVe](https://github.com/sQVe)! - A receiver of a handover reports to its own user and sends
  nothing back. It replies only when the message asks, and only through the `handover` tool's `send`
  action, never `hc send` in bash.

- [#488](https://github.com/sQVe/tau/pull/488)
  [`56f3c1e`](https://github.com/sQVe/tau/commit/56f3c1efc8b4931b77215719cf2d136932f4ec4f) Thanks
  [@sQVe](https://github.com/sQVe)! - A subagent launch no longer sends the text of a file outside
  `.tau/slices/` to the route classifier when the ticket path in the brief is a symlink or sits
  below a symlinked directory. The launch reads a ticket only when its real path is inside the
  outermost `.tau/slices` directory of the path, and only from the file it checked.

- [#465](https://github.com/sQVe/tau/pull/465)
  [`b5f4489`](https://github.com/sQVe/tau/commit/b5f448996b782e55e570015cee1d3483a33c41b1) Thanks
  [@sQVe](https://github.com/sQVe)! - Install worker profile packages under one lock per Pi cache
  and start workers from a launch-specific snapshot of each install, so another session's install
  cannot change what a worker loads.

- [#610](https://github.com/sQVe/tau/pull/610)
  [`8824baa`](https://github.com/sQVe/tau/commit/8824baa70fd557bc492365e5ec9af6ef4a7c0cf6) Thanks
  [@sQVe](https://github.com/sQVe)! - Shorten the always-loaded coding, writing, workflow, worker,
  and manager instruction texts without dropping any rule, and lower the prompt-budget session
  ceilings to the new sizes.

- [#302](https://github.com/sQVe/tau/pull/302)
  [`491b5b9`](https://github.com/sQVe/tau/commit/491b5b9dd064ebf716ed7d46a0a1a0e8fe4ffade) Thanks
  [@sQVe](https://github.com/sQVe)! - The tracker skill creates agent tickets whose title is only
  digits.

- [#498](https://github.com/sQVe/tau/pull/498)
  [`c5aa3ba`](https://github.com/sQVe/tau/commit/c5aa3baaa68730c9c5001f60a70199a8b968de4e) Thanks
  [@sQVe](https://github.com/sQVe)! - The tracker reads its own `tracker` config. A case-duplicate
  or bad `tracker.repositories` entry for another repository no longer stops the tracker lines for
  this checkout. A duplicate entry for this checkout's repository still stops them and names both
  keys.

- [#365](https://github.com/sQVe/tau/pull/365)
  [`cdb006a`](https://github.com/sQVe/tau/commit/cdb006a594eb3352c06366ae7a03173ff083b179) Thanks
  [@sQVe](https://github.com/sQVe)! - The `tracker_evidence` duplicate search now finds every open
  match in the team, and it no longer reports an incomplete search for almost any term. A team key
  Linear does not know is now a search gap.

- [#277](https://github.com/sQVe/tau/pull/277)
  [`27ba010`](https://github.com/sQVe/tau/commit/27ba0107debdf2332209b1270fcf52c8fe6be83b) Thanks
  [@sQVe](https://github.com/sQVe)! - `tracker` no longer gives manual commands to create slices,
  add or remove their dependencies, or reorder them. It sends those writes to the `slice` tool, and
  containers and slices get no labels. It keeps its commands for bugs, human tickets, agent tickets,
  dependencies outside the container, and the In Progress move.

- [#404](https://github.com/sQVe/tau/pull/404)
  [`bab4f5c`](https://github.com/sQVe/tau/commit/bab4f5c04d13c2abe996d43ac59178a406830369) Thanks
  [@sQVe](https://github.com/sQVe)! - When `.pi/tau.json` has no valid `mutation.argv`, the
  `mutation_check` error now gives `["pnpm", "exec", "mutation"]` as its example. That is the
  command of the shared [`@sqve/mutation`](https://www.npmjs.com/package/@sqve/mutation) package,
  which replaces copying Tau's mutation script into each repository.

- [#431](https://github.com/sQVe/tau/pull/431)
  [`ce546ef`](https://github.com/sQVe/tau/commit/ce546ef9f0687ea50632edbb047d60fc6e435ec0) Thanks
  [@sQVe](https://github.com/sQVe)! - Strip ANSI escapes and lint-staged progress lines from commit
  hook failures. Mark the `ask_user_question` length limits as hard limits, keep the pr publish
  question's `problem` short, post `--body-file` comments only after the file write returns, name
  one `write` call per file as the way to write several files, and hand an approved task over after
  creating its worktree from the bare repository root.

- [#455](https://github.com/sQVe/tau/pull/455)
  [`18dd7e8`](https://github.com/sQVe/tau/commit/18dd7e8c2cac625f8752c1187a8b2bb18ef6ffc2) Thanks
  [@sQVe](https://github.com/sQVe)! - Run Git commands through one shared runner so inherited
  repository and index settings do not redirect commits or draft-review diffs. Keep completed-commit
  reporting separate from staging and rollback without changing commit results. Keep commit objects
  in the working repository when Pi inherits `GIT_OBJECT_DIRECTORY` or
  `GIT_ALTERNATE_OBJECT_DIRECTORIES`.

  Fix Git commands hanging after Git exits when a hook descendant keeps its output handles open.

- [#596](https://github.com/sQVe/tau/pull/596)
  [`dbf1d4e`](https://github.com/sQVe/tau/commit/dbf1d4ea0d002b497024873534fd1c0f42a7f7e6) Thanks
  [@sQVe](https://github.com/sQVe)! - `draft_review` writes a versioned `request.json` into each
  review record. When a viewer writes a versioned `comments.json` there, collect validates it and
  returns its comments instead of reading tuicr.

- [#499](https://github.com/sQVe/tau/pull/499)
  [`b0980b7`](https://github.com/sQVe/tau/commit/b0980b750f6de2dd0992a8b7d812c1bf1c3f7a23) Thanks
  [@sQVe](https://github.com/sQVe)! - The wait guard reads bash commands with the same shell parser
  as the commit guard. It ignores `sleep` in comments and quoted text, and still counts it in
  command substitutions and in scripts that a shell runs.

- [#346](https://github.com/sQVe/tau/pull/346)
  [`7ba5031`](https://github.com/sQVe/tau/commit/7ba50310c6b3cc29cab70f543f60ef294f799465) Thanks
  [@sQVe](https://github.com/sQVe)! - Worker notices now wake an idle manager without adding a
  filler user message to the session.

- [#642](https://github.com/sQVe/tau/pull/642)
  [`f9c462c`](https://github.com/sQVe/tau/commit/f9c462c8fa5cf9fa29c878595d52c33154295639) Thanks
  [@sQVe](https://github.com/sQVe)! - Warn at session start when Tau's checkout is behind its
  upstream branch.

- [#328](https://github.com/sQVe/tau/pull/328)
  [`e63cb23`](https://github.com/sQVe/tau/commit/e63cb23176385831045941659d8f5afd6fcc9590) Thanks
  [@sQVe](https://github.com/sQVe)! - Warn once per session about unknown keys in `tau.json` and
  `.pi/tau.json`, at any depth under `profiles`, `tracker`, `browser`, and `tdd`, instead of
  failing. A newer Tau can then add a key without breaking older checkouts that read the same user
  file. Wrong types and missing fields still fail, but only the entry they are in: a bad
  `profiles.scout` blocks only `scout` launches, a bad route turns routing off for its profile and
  keeps its `model`, and a bad `tracker.repositories` entry fails only the repository it names.

- [#441](https://github.com/sQVe/tau/pull/441)
  [`d90a790`](https://github.com/sQVe/tau/commit/d90a7904719151cc5e10dc694d2233c98df27848) Thanks
  [@sQVe](https://github.com/sQVe)! - Tau warns once per session for each unknown top-level key in
  the user or repository `tau.json`, naming the file and the key.

- [#333](https://github.com/sQVe/tau/pull/333)
  [`efff6bf`](https://github.com/sQVe/tau/commit/efff6bf3cbe77c5cb3647afe945c6737e6f0ce38) Thanks
  [@sQVe](https://github.com/sQVe)! - Read each worker's activity once per widget row instead of
  twice. The row reads it again only when the worker status cannot be read.

- [#582](https://github.com/sQVe/tau/pull/582)
  [`d9d52e0`](https://github.com/sQVe/tau/commit/d9d52e00e4615336e641f391fc2aa3f10ef49793) Thanks
  [@sQVe](https://github.com/sQVe)! - Deliver worker reports, questions, and stops through `hc`
  events instead of typed notes in the manager pane. Workers now start with `no_notify`, and a
  finished worker without a report gets one short message.

- [#592](https://github.com/sQVe/tau/pull/592)
  [`b0de824`](https://github.com/sQVe/tau/commit/b0de8244315ebabbce9ded18fe204fb43cd422cc) Thanks
  [@sQVe](https://github.com/sQVe)! - Worker launch now skips a directory named `pi` on `PATH` and
  uses the next `pi` executable. Before, the launch failed with a permission error.

- [#592](https://github.com/sQVe/tau/pull/592)
  [`b0de824`](https://github.com/sQVe/tau/commit/b0de8244315ebabbce9ded18fe204fb43cd422cc) Thanks
  [@sQVe](https://github.com/sQVe)! - Workers now report `working` from the start of their run.
  Before, a worker could report `idle` for its whole first run.

- [#601](https://github.com/sQVe/tau/pull/601)
  [`2adf10e`](https://github.com/sQVe/tau/commit/2adf10e4109a66c35235c616c8fd7ed51c0b4c2e) Thanks
  [@sQVe](https://github.com/sQVe)! - Workers time their own deadline warning. The manager's
  deadline watchdog now only kills; it no longer types a warning into the worker.

- [#360](https://github.com/sQVe/tau/pull/360)
  [`c821dd4`](https://github.com/sQVe/tau/commit/c821dd42e4de93d01804445ad5bdc12120ba3211) Thanks
  [@sQVe](https://github.com/sQVe)! - A worker that loads a skill named like an Object property,
  such as `constructor`, no longer gets an invalid tool and fails to start.

- [#560](https://github.com/sQVe/tau/pull/560)
  [`cbded42`](https://github.com/sQVe/tau/commit/cbded424968a95f51a7a85ac9bf18156153a0ad5) Thanks
  [@sQVe](https://github.com/sQVe)! - A launched worker inherits `XDG_RUNTIME_DIR` and
  `XDG_STATE_HOME` from its `hc` core instead of the manager's process environment, so the worker
  stays in the manager's session. The worker keeps the rest of the manager's environment, including
  `HOME` and the other XDG settings.

- [#572](https://github.com/sQVe/tau/pull/572)
  [`540466a`](https://github.com/sQVe/tau/commit/540466ad4b896013f096fe7eeebe361d028a2474) Thanks
  [@sQVe](https://github.com/sQVe)! - The worktree skill now opens a branch that already has a
  worktree. Grove refuses `grove add` for such a branch, so the skill takes the checkout path from
  Grove's refusal and opens that checkout as a space, instead of reporting a failure and stopping.

## 1.0.0

### Major Changes

- [#20](https://github.com/sQVe/tau/pull/20)
  [`7cf58d2`](https://github.com/sQVe/tau/commit/7cf58d2f88448a64c3fd1a358e96c053d65db0d9) Thanks
  [@sQVe](https://github.com/sQVe)! - Update comment review to use the session's model registry and
  migrate schemas to TypeBox 1.x.

### Minor Changes

- [#45](https://github.com/sQVe/tau/pull/45)
  [`7ea0bab`](https://github.com/sQVe/tau/commit/7ea0bab2bd4216c31b4eb9cbae5e47a7a50da87b) Thanks
  [@sQVe](https://github.com/sQVe)! - Replace blocking TDD enforcement with short, nonblocking
  session-local hints. Keep actual test reports when inputs change or freshness is unknown.
  Full-suite passes no longer require prior RED or focused renewal after formatting. Remove saved
  TDD permissions, `/tdd`, and gate notices without changing commit checks, review, or approval. Add
  the `tdd` skill to guide focused tests and full verification without edit permissions.

- [#180](https://github.com/sQVe/tau/pull/180)
  [`da2b48e`](https://github.com/sQVe/tau/commit/da2b48e21cc259a5f2dc0e640fcc793a921bc833) Thanks
  [@sQVe](https://github.com/sQVe)! - Refuse any model outside an `allowedModels` list in
  `~/.pi/agent/tau.json`. A trusted repository's `.pi/tau.json` can only remove models from that
  list, and a repository list that adds one is an error. The list covers subagent launches,
  configured worker models, saved worker replays, the `bulk_read` model, and an `answerModel` passed
  to web answers. A refusal names the model, the effective list, and the files it came from, and Tau
  never falls back to another model. Without the list, nothing changes.

- [#74](https://github.com/sQVe/tau/pull/74)
  [`3ee3d7a`](https://github.com/sQVe/tau/commit/3ee3d7a70d82ff56ff92ca0ca851c3c3db91ceed) Thanks
  [@sQVe](https://github.com/sQVe)! - Send subagent tools and notices only the worker fields the
  model needs. `subagent_status`, `subagent_follow_up`, and `subagent_cancel` return a named
  allowlist instead of the full saved record, while `details` keeps the full object for renderers.
  `recovery`, `capacityHeld`, `unconfirmedChildren`, and `descendantEvidence` appear only for
  `cleanupUnconfirmed` and `notOwned`, and record directories and native file paths leave the model
  content.

  Notices are now status snapshots taken when sent, delivered as a steer for questions and as a next
  turn message otherwise. A notice without `state` means the parent could not read the task records;
  inspect its `recovery`. When saved records are unreadable, `subagent_status` now returns that same
  shape with `recovery` instead of an error. Submission receipts narrow to `{id, state?, detail?}`,
  Pi reply content includes `questionId`, and tool descriptions explain the worker states, reply
  delivery values, and follow-up eligibility.

- [#18](https://github.com/sQVe/tau/pull/18)
  [`f07a357`](https://github.com/sQVe/tau/commit/f07a3576220750c0046620ccea2b8b2e7d6bb62d) Thanks
  [@sQVe](https://github.com/sQVe)! - Bundle the `@juicesharp/rpiv-ask-user-question` package so Pi
  loads its `ask_user_question` tool with Tau. Tau checks at session start that the tool is
  registered and reports an extension error when it is missing.

- [#15](https://github.com/sQVe/tau/pull/15)
  [`0e843e4`](https://github.com/sQVe/tau/commit/0e843e49e73621e261556bd921c50a24df88519a) Thanks
  [@sQVe](https://github.com/sQVe)! - Load plain-language writing instructions into every ordinary
  Pi agent run. Keep the instructions beside the writing extension and report an error if they are
  missing or blank.

- [#77](https://github.com/sQVe/tau/pull/77)
  [`76a04c0`](https://github.com/sQVe/tau/commit/76a04c061c86a41e54844cc078eddd03e593eb83) Thanks
  [@sQVe](https://github.com/sQVe)! - Give editing workers the complete outcome: acceptance
  criteria, the assignment baseline, editing ownership of a worktree the parent gives to one editor,
  and the Changes, Evidence, Decisions, and Concerns handoff. Pi and generic herdr workers receive
  the same contract, while investigators keep their read-only boundary.

  Saved handoffs ask for a content reference captured at check time: a saved full diff plus hashes
  of relevant untracked files, alongside the assignment baseline. A separate output path names the
  check result, and the worker states when the current work cannot be compared to that reference.
  Status marks which handoff section headings a saved report is missing, so older or incomplete
  reports stay honest without reading evidence strings.

  Wake the parent manager for terminal worker notices, including success, failure, incomplete, and
  undelivered outcomes, so an idle manager reacts without a new user prompt. Question notices keep
  steering.

  Treat a saved report as the worker handoff. Its reported checks are reusable evidence for the work
  state they name; repeat a check only for a concrete reason. Review still reads the diff, and
  accepting evidence is not accepting correctness.

  Run one full suite: a repository full check satisfies full verification, so do not repeat the
  suite only for bookkeeping.

- [#63](https://github.com/sQVe/tau/pull/63)
  [`7a2623a`](https://github.com/sQVe/tau/commit/7a2623ae9706bc8611de9de95605bc5652c9bedf) Thanks
  [@sQVe](https://github.com/sQVe)! - Allow nested Pi workers with exact inherited model and safety
  settings. Root workers and descendants share one saved capacity cap, with immediate full or busy
  refusal instead of a queue. Waiting and uncertain work retain capacity until cleanup is confirmed.
  Preserve child results without bypassing pending parent clarifications.

- [#56](https://github.com/sQVe/tau/pull/56)
  [`f93cbc4`](https://github.com/sQVe/tau/commit/f93cbc439ca79cc3b9bd1d9abdb42e1305fcf85c) Thanks
  [@sQVe](https://github.com/sQVe)! - Add trusted Pi investigator and editing workers in herdr.
  Bundle CC Safety Net as a runtime integration so clean installs can launch workers. Keep CC Safety
  Net active, save validated handover records and native session references, and bound cancellation
  attempts with a parent-owned deadline. Refuse unavailable models and unsupported harnesses without
  automatic retries.

  Bundled roles use medium effort, adjusted to the model's supported level, without model or effort
  settings in their markdown. Keep existing custom profile settings and explicit model selection.
  Accept blank and comment lines in profile frontmatter without relaxing validation.

  Honor the parent's extension-discovery selection and replay validated integrations without
  rediscovering disabled packages. Detect worker exits before readiness. Attempt owned cleanup even
  when receipt I/O fails, and retain native references and manual cleanup details in errors.

- [#201](https://github.com/sQVe/tau/pull/201)
  [`766b808`](https://github.com/sQVe/tau/commit/766b8089196e2e6dadfbfcf418184e5dde2c87e1) Thanks
  [@sQVe](https://github.com/sQVe)! - Deliver Tau's instructions to Claude models through
  `pi-claude-bridge`. Tau now adds the coding, writing, and workflow instructions, the bare-root
  rule, worker instructions, and the manager, `bulk_read`, and `commit` guidelines to Pi's
  `appendSystemPrompt` instead of replacing the system prompt, which the bridge dropped. A worker
  notice that arrives while the parent is idle now starts the turn with a short user message, so
  that turn keeps the instructions. `pnpm check` fails when the installed `pi` differs from Tau's Pi
  dependency in minor version.

- [#1](https://github.com/sQVe/tau/pull/1)
  [`24c8e0a`](https://github.com/sQVe/tau/commit/24c8e0a6ae10bc7d8352ca45cfb34c85d7effa2b) Thanks
  [@sQVe](https://github.com/sQVe)! - Set up the Tau repository with project documentation,
  TypeScript and Vite+ tooling, required checks, and automated workflows for CI, changesets, and
  releases.

- [#60](https://github.com/sQVe/tau/pull/60)
  [`bbb1155`](https://github.com/sQVe/tau/commit/bbb1155c04269b752f25eea5554e9aca35376336) Thanks
  [@sQVe](https://github.com/sQVe)! - Add the `/bro` command. It runs the bro skill like `/commit`
  runs the commit skill.

- [#17](https://github.com/sQVe/tau/pull/17)
  [`ed1b1c8`](https://github.com/sQVe/tau/commit/ed1b1c8eacd270e8a9d1a5d75b2638d945f907ea) Thanks
  [@sQVe](https://github.com/sQVe)! - Add the bro skill. It restates the previous message in plain
  language: what happened, what it means, and what to do next, without re-running the work or
  changing the reported outcome.

- [#237](https://github.com/sQVe/tau/pull/237)
  [`e924b26`](https://github.com/sQVe/tau/commit/e924b2667a3b3900e231edc0c1a81e773c9982fc) Thanks
  [@sQVe](https://github.com/sQVe)! - Add a bundled `browser` subagent profile for browser work the
  manager delegates, such as lookups, forms, page checks, and screenshots. It loads
  `npm:pi-agent-browser-native` and does not edit the worktree. Like every profile, it needs a
  model: add a `profiles.browser` entry to `~/.pi/agent/tau.json`, or rely on `profiles.default`.
  The manager now sends browser work to it. When a worker needs a login, the manager asks the user
  to sign in once in the browser package's Chrome profile, then cancels the waiting worker and
  starts a new one. Set `browser.loginCommand` in the user `tau.json` to have the manager name the
  command that opens that profile. Only the user file may set it.

  Add a `browser` instruction set with the rules that keep the configured Chrome profile: automatic
  sessions, no explicit profile or browser path, no new profile folders, a check that the page is
  signed in, a stop on a login wall unless the task gives credentials, and the `close` command at
  the end. The `browser` and `qa` profiles load it. Profiles without `instruction-sets:` still load
  `writing`, `coding`, and `workflow`, and the manager does not load the browser rules.

  Task records move to format 7, which allows the `browser` set. Follow-ups of older tasks keep
  their sets.

  After this release, remove `npm:pi-agent-browser-native` from `packages` in your Pi settings if
  the manager should no longer use the browser itself.

- [#35](https://github.com/sQVe/tau/pull/35)
  [`02b4d3a`](https://github.com/sQVe/tau/commit/02b4d3a5776a112d1250588246cd4fc97e9f2556) Thanks
  [@sQVe](https://github.com/sQVe)! - Add `bulk_read`, which asks a configured model for concise
  answers about files, and a 400-line read clamp with a `bulk_read` hint.

- [#179](https://github.com/sQVe/tau/pull/179)
  [`dc3f6af`](https://github.com/sQVe/tau/commit/dc3f6afb33b9e8c7d8a9c699be1f65b5b571af2c) Thanks
  [@sQVe](https://github.com/sQVe)! - Cap worker reports in parent notices and `subagent_status`
  results at 8,000 characters of summary and evidence. A capped result carries `truncated: true` and
  `reportFile`, the path of the saved report, which keeps the full text.

- [#64](https://github.com/sQVe/tau/pull/64)
  [`757287e`](https://github.com/sQVe/tau/commit/757287e1e78937a52ff34a277f487c1d2228dbf3) Thanks
  [@sQVe](https://github.com/sQVe)! - Add Claude Code investigators and editing workers. Select
  `harness: claude` or use a profile with `cli: claude`, and provide a Claude model. Workers share
  Tau's records, questions, nested delegation, deadlines, and cancellation. Follow-ups can resume a
  completed worker's native conversation after confirmed cleanup.

  Claude workers require saved `bypassPermissions` settings with startup confirmation skipped, plus
  an enabled CC Safety Net plugin that passes Tau's safety probe. Tau passes no permission flag.
  Native delegation and questionnaires are unavailable; workers use Tau's parent-owned tools
  instead.

  Worker status includes available native Claude token counts, not subscription allowance or
  invoiced cost.

- [#29](https://github.com/sQVe/tau/pull/29)
  [`644fdd7`](https://github.com/sQVe/tau/commit/644fdd7018146341e554d9217bbbe7f37fb156bc) Thanks
  [@sQVe](https://github.com/sQVe)! - Require a language tag on every code block in the writing
  instructions.

- [#162](https://github.com/sQVe/tau/pull/162)
  [`e9931e1`](https://github.com/sQVe/tau/commit/e9931e17a8bdbaa3d5141cff8a32250644d41672) Thanks
  [@sQVe](https://github.com/sQVe)! - Add the `/code-review` command and skill. It reviews a branch,
  uncommitted work, a commit or range, or named files. A fast review, the default, uses one fresh
  reviewer that checks its own findings. `/code-review deep` adds a fresh checker that tests each
  finding and looks for omissions. Each finding states whether it was checked independently.

- [#28](https://github.com/sQVe/tau/pull/28)
  [`4f0f242`](https://github.com/sQVe/tau/commit/4f0f2427f40682dfcab6311bd64a7fcf3d3bf881) Thanks
  [@sQVe](https://github.com/sQVe)! - Add coding instructions to every ordinary agent run. They
  require blank lines between logical steps inside a function. Move the rules about which comments
  to keep from the writing instructions to the coding instructions. One file governs text and the
  other governs code.

- [#70](https://github.com/sQVe/tau/pull/70)
  [`b0823bf`](https://github.com/sQVe/tau/commit/b0823bfba99e5d3509d45babb258e573b49132af) Thanks
  [@sQVe](https://github.com/sQVe)! - Add three test rules to the coding instructions. Each test
  defends one behavior a caller can observe. A refusal test asserts the error and that nothing else
  changed. Assertions stay out of fakes and callbacks whose errors production code may catch.

- [#14](https://github.com/sQVe/tau/pull/14)
  [`e895c12`](https://github.com/sQVe/tau/commit/e895c12e27e22d070b6be930078c2d7b80d79246) Thanks
  [@sQVe](https://github.com/sQVe)! - Review staged comments before commit approval using the
  session model. Return blocking findings for up to two automatic correction attempts, keep
  missing-comment suggestions advisory, and require an explicit user waiver for unresolved findings
  or failed reviews. Recheck changed content, including changes made by commit hooks.

- [#22](https://github.com/sQVe/tau/pull/22)
  [`456c93c`](https://github.com/sQVe/tau/commit/456c93c73b13dfede49bda046e94e4e8c294556a) Thanks
  [@sQVe](https://github.com/sQVe)! - Accept all logical commit groups in one `commit` tool call.
  Run each group's review and approval overlay in order. Press `A` to approve all remaining groups.

- [#11](https://github.com/sQVe/tau/pull/11)
  [`16ae186`](https://github.com/sQVe/tau/commit/16ae186407a7ec9b075f12f93d325c4cd6654db7) Thanks
  [@sQVe](https://github.com/sQVe)! - Replace the commit tool's yes/no confirmation dialog with an
  overlay showing the subject, body, and per-file diff statistics. Offer choices to approve, edit
  the subject, edit the body, skip, or abort.

- [#32](https://github.com/sQVe/tau/pull/32)
  [`30c64ea`](https://github.com/sQVe/tau/commit/30c64eaffbee20b7fdd7c2ef175117fd56f4d4cf) Thanks
  [@sQVe](https://github.com/sQVe)! - Add `--auto-approve-commits` for unattended Pi runs. Commit
  confirmation is skipped, including when no UI is available. Checks and comment review still apply.
  Reviews needing a human waiver return an error instead of opening a dialog. Normal runs still
  require confirmation.

- [#3](https://github.com/sQVe/tau/pull/3)
  [`81ee47c`](https://github.com/sQVe/tau/commit/81ee47c4f16bc6e558f24be081a802408d65a3ab) Thanks
  [@sQVe](https://github.com/sQVe)! - Add a commit skill with a typed tool, a tree-sitter-bash
  guard, and required terminal confirmation.

- [#48](https://github.com/sQVe/tau/pull/48)
  [`c315245`](https://github.com/sQVe/tau/commit/c31524583905da803fb5f83fece6e28aadb3e917) Thanks
  [@sQVe](https://github.com/sQVe)! - Commit without human approval in every mode. Remove the
  approval overlay, message editor, and startup preapproval flag. Failed message checks and blocking
  comment reviews return tool errors. Preparation-added files require explicit assignment in a new
  call. Preparation, recovery, and checks remain enabled.

- [#239](https://github.com/sQVe/tau/pull/239)
  [`dd44b9e`](https://github.com/sQVe/tau/commit/dd44b9eb8d06db4d33f3c4bf915c0baf2092ad5a) Thanks
  [@sQVe](https://github.com/sQVe)! - Suggest `/compact` once a manager session's context passes
  200,000 tokens. Tau shows the notice once per crossing and never compacts by itself.

  After a compaction, the manager gets a list of its workers that have not stopped and their pending
  question IDs with the next prompt. Tau sends nothing when every worker has stopped with no pending
  question.

  A worker notice that arrives during `/compact` now joins the next prompt instead of starting a
  turn beside the summary.

- [#195](https://github.com/sQVe/tau/pull/195)
  [`36de202`](https://github.com/sQVe/tau/commit/36de2026d619ed50e5298dabe878f6b7e9a81f0e) Thanks
  [@sQVe](https://github.com/sQVe)! - Put user decisions first in replies. Number each decision, say
  what it changes, and give lettered options with the recommendation first.

- [#138](https://github.com/sQVe/tau/pull/138)
  [`d5be875`](https://github.com/sQVe/tau/commit/d5be87542aa458ded3020725c714e2c5670198d0) Thanks
  [@sQVe](https://github.com/sQVe)! - `timeoutSeconds` is optional: investigation profiles get 30
  minutes and editing profiles 60. A launch at the worker cap now lists the live workers with their
  deadlines and says to retry after a stop notice.

- [#74](https://github.com/sQVe/tau/pull/74)
  [`3ee3d7a`](https://github.com/sQVe/tau/commit/3ee3d7a70d82ff56ff92ca0ca851c3c3db91ceed) Thanks
  [@sQVe](https://github.com/sQVe)! - Replace the subagent status lifecycle flags with one derived
  `state`. `subagent_status` now reports `starting`, `running`, `awaitingReply`, `reported`,
  `stopping`, `stopped`, `cleanupUnconfirmed`, or `notOwned`, plus `recovery` for
  `cleanupUnconfirmed` and `notOwned`. `outcome` is omitted until a report, terminal event, settled
  record, or cleanup exists. Generic workers report `nativeState` only for an owned live handle.

  Replies now return a `delivery` value: `sent`, `uncertain`, `notResent`, or `notDelivered`. Pi
  replies never throw after the reply is saved.

  `subagent_history` drops `sourceFile`, `rootSessionId`, `rootSessionFile`, and the paging and
  retrieval metadata. Candidates carry `state`, exclude the current session and its ancestors, and
  include `reportFile` only when report fields are truncated. `nativeSessionFile` appears only for
  native-only sessions or unavailable native evidence.

- [#246](https://github.com/sQVe/tau/pull/246)
  [`8722989`](https://github.com/sQVe/tau/commit/8722989e755d19b74522f3759222c6476bfafbeb) Thanks
  [@sQVe](https://github.com/sQVe)! - Add the `diagram` skill. Agents use it when they explain how
  parts of a system connect, and draw Mermaid diagrams that Pi renders in the terminal instead of
  showing raw source. Run `/diagram <topic>` to get an explanation of that topic with one or more
  diagrams.

- [#51](https://github.com/sQVe/tau/pull/51)
  [`9be221d`](https://github.com/sQVe/tau/commit/9be221dc5091ee7d738335e693166508c26e15bc) Thanks
  [@sQVe](https://github.com/sQVe)! - Stage commit groups directly on the real index and use
  installed Git hooks. Remove preparation, recovery archives, and Tau-run project and message
  checks. The commit tool no longer reads `tau.json`. Comment review and guards against hook
  rewrites remain in place.

  Reject directory requests before staging. Preserve unexpected concurrent staging and clean up
  hook-added files from the repository root, including when called from a subdirectory.

- [#161](https://github.com/sQVe/tau/pull/161)
  [`ecab845`](https://github.com/sQVe/tau/commit/ecab8453993402320e8a233f004d460a5998e8b3) Thanks
  [@sQVe](https://github.com/sQVe)! - Run each Pi worker as its pane's own process instead of typing
  Pi into a shell. A Pi worker that finishes, is cancelled, or times out no longer leaves its pane
  or an empty "Tau workers" tab behind. Pi workers started by an earlier Tau cannot be reattached;
  start a fresh task instead.

- [#61](https://github.com/sQVe/tau/pull/61)
  [`d5645b5`](https://github.com/sQVe/tau/commit/d5645b58412c28cf012dc5e8bbdc46a309ff1ea5) Thanks
  [@sQVe](https://github.com/sQVe)! - Let active Pi workers ask their parent for clarification
  without exiting. Save validated questions, replies, and worker acknowledgements separately.
  Deliver replies once through herdr after checking the original worker identity. Preserve the
  assigned scope, saved settings, and original parent-owned deadline while waiting. A waiting worker
  stops when its parent controller closes or its process exits, since no reply can arrive.

  Recover pending questions and reply receipts with `subagent_status`. Repeated recovery preserves
  accepted content and does not resend uncertain deliveries. Acknowledgement records worker receipt,
  not successful side effects. Saved evidence after parent exit does not imply continuing
  enforcement.

  Use versioned provider fingerprints for new workers so resolved API-key rotation can preserve
  saved settings. Keep legacy hashes strict and refuse changed headers or configuration. New
  fingerprints also bind the complete `models.json` file, so unrelated edits to that file require a
  fresh task. Compare live provider settings, including resolved keys, with a fresh reconstruction
  at launch, saved-loadout validation, and worker startup. Refuse differing current keys, including
  rotation during validation, because they cannot be distinguished from stale literal configuration.
  Rotation between resolution and startup remains supported when current settings agree. Validate
  saved loadouts without rediscovering profiles.

  Persist role-prefixed, two-character Nano ID worker names alongside full task IDs. Check retained
  parent-session names and all live herdr names before publication, with bounded collision attempts.
  Failed live listing and uncertain startup never trigger a launch retry.

  Add read-only `subagent_history` for the current root session and its validated descendants.
  Return clarification candidates for ambiguous names, IDs, or descriptions. Retain reports and
  native references after pane cleanup or missing transcripts. History does not grant reply/cancel
  ownership, resume work, or copy transcripts. Older records remain unnamed.

  Page bounded history previews without changing full-match ambiguity. Keep source-file references
  for complete records. Include explicit current and ancestor session files regardless of filename
  extension, and merge discovered metadata without duplicate candidates.

  Add explicit `subagent_follow_up` for an exact saved task in the authorized root-session tree.
  Require a valid final handover and confirmed parent cleanup. Start a new task ID, friendly name,
  and bounded deadline on the same native session, with unchanged saved settings and original native
  lineage. Preserve earlier task/report records and keep same-task restart refused.

  Claim one successor per predecessor before native opening. Recheck the existing regular native
  file and refuse known live writers. Preserve uncertain claims and preparation evidence; never
  retry or reclaim by age. Claims coordinate Tau launchers, not arbitrary manual Pi writers. History
  shows validated continuation chains without choosing their newest task automatically.

- [#105](https://github.com/sQVe/tau/pull/105)
  [`5b1f517`](https://github.com/sQVe/tau/commit/5b1f51737cf9a981c7404f7c0c299c0d1862df8a) Thanks
  [@sQVe](https://github.com/sQVe)! - Start Pi workers from explicit settings: the requested or
  profile model as provider/id and the saved Pi configuration. Tau no longer reloads the parent's
  extensions or fingerprints its runtime, so workers on providers that register once per process,
  such as claude-bridge, launch again. A missing worker model names the configured models.
  Follow-ups replay the saved model, thinking, cwd, and agent directory only. Earlier task records
  are skipped as retired.

- [#34](https://github.com/sQVe/tau/pull/34)
  [`36bdff4`](https://github.com/sQVe/tau/commit/36bdff4a20b694ac3568efbd007c8bb8bed29bbd) Thanks
  [@sQVe](https://github.com/sQVe)! - Configure commit commands with optional `prepare` and `check`
  argv arrays in root `tau.json`. Preparation runs once per executed staged group. Checks use the
  staged candidate's own config. Remove package-script and package-manager discovery; report missing
  commands without fallback. Reject malformed or unknown settings, and tell users to rename obsolete
  `fix` to `prepare`. Message checks and hook policy are now selected by the staged candidate. Keep
  human Git hooks and commit guards independent of Tau's final-commit hook policy. Tau's staged hook
  checks lint and formatting without rewriting approved files.

- [#65](https://github.com/sQVe/tau/pull/65)
  [`40efcee`](https://github.com/sQVe/tau/commit/40efceeca3cbd8fc03f0c0fbde17ee801769c79b) Thanks
  [@sQVe](https://github.com/sQVe)! - Replace the Claude execution bridge with one generic herdr
  workflow for non-Pi workers. Native configuration needs explicit user approval. Native controls
  remain in force, but Tau does not verify their enforcement or the model used. Completed report
  files provide durable handover; plain-text delivery does not imply task acceptance.

  Keep Pi's safety checks, questions, reports, nesting, and native follow-ups. Saved Pi worker
  records now require the current shape: an explicit `pi` harness, provider fingerprint version 2,
  the `noExtensions` audit field, and tree ancestry. Records from an earlier saved format, including
  retired Claude records, are not read, migrated, or continued; start a fresh task. Native waits
  keep their original deadline, and uncertain delivery or cleanup never triggers an automatic retry.

- [#97](https://github.com/sQVe/tau/pull/97)
  [`3bb44e4`](https://github.com/sQVe/tau/commit/3bb44e4bdd9d3c47bad1d4abe30e37a8200dc0e5) Thanks
  [@sQVe](https://github.com/sQVe)! - Add the handoff skill. When work belongs in another workspace,
  the agent sends a one-way message through a file to the herdr agent there instead of editing,
  testing, or committing that worktree itself.

- [#74](https://github.com/sQVe/tau/pull/74)
  [`3ee3d7a`](https://github.com/sQVe/tau/commit/3ee3d7a70d82ff56ff92ca0ca851c3c3db91ceed) Thanks
  [@sQVe](https://github.com/sQVe)! - Keep the reason on worker notices and records. Collapsed
  status lines now show a startup failure, an undelivered or uncertain assignment, and a blocked or
  unknown native state for every live state, as a short fixed phrase; ctrl+o shows the full reason.
  `subagent_status` content includes a bounded `observationIssue`, and a pending question gains
  `replySaved: true` once its reply is saved.

  `subagent`, `subagent_follow_up`, and `subagent_cancel` return the unreadable-evidence object
  instead of an error when saved records cannot be read. A corrupt acknowledgement record no longer
  makes a saved Pi reply look failed, `subagent_history` no longer lists the calling worker's own
  task or its parent task, and a result saved with an old prose delivery value falls back to Pi's
  default rendering.

- [#99](https://github.com/sQVe/tau/pull/99)
  [`2bab28b`](https://github.com/sQVe/tau/commit/2bab28b942315b1518701804fea2116893c9c696) Thanks
  [@sQVe](https://github.com/sQVe)! - Show aligned live worker progress and browse grouped worker
  history, reports, recovery details, model observations, and available Pi usage. Worker panes
  display their name with the harness and a known model, and unresolved worker states use explicit
  counts instead of a generic attention label. Worker details include the latest phase description
  and its report time.

  The compact widget lists worker name, status, short task name, and model. Related columns stay
  adjacent, the model is muted and drops first on narrow terminals, and unused width stays after the
  last column. The full model stays in the details view. When nothing is active or waiting, the
  widget renders one muted summary line with stopped, status-unknown, and cleanup-unconfirmed counts
  instead of a box of records that can no longer change. Those records stay in history.

  History rows show the worker name, state, short task label, optional model, and one right-aligned
  time. The filter matches the displayed label, and the full task prompt stays in the details view.
  Launch and follow-up accept an optional short label; older records fall back to the first
  meaningful task line.

  The selected details show a short task name and key facts first. The full task prompt is a
  separate section, keeps its paragraphs, and is reachable on demand. `ctrl+d` and `ctrl+u` scroll
  half a page.

- [#135](https://github.com/sQVe/tau/pull/135)
  [`ea44de4`](https://github.com/sQVe/tau/commit/ea44de402b9f1cde76565c36a2e1ff21bbb3aae8) Thanks
  [@sQVe](https://github.com/sQVe)! - Guide manager sessions inside herdr to delegate on their own.
  Managers now send non-trivial implementation to a `worker`, wide questions to a `scout`, and
  finished changes to a `reviewer` without waiting for the user to ask. They keep small edits,
  questions, and user conversation. Workers and sessions outside herdr do not get this guidance.

- [#75](https://github.com/sQVe/tau/pull/75)
  [`3e1af54`](https://github.com/sQVe/tau/commit/3e1af548131923eb3c6ff0fe1ca2f77f8acb3a3b) Thanks
  [@sQVe](https://github.com/sQVe)! - Launch non-Pi workers without a parent approval dialog. The
  dialog fired on every launch, and the model also asked the user first, so each launch cost two
  approvals for the same configuration. The sandbox checks remain: native-controls is required, the
  report directory must already exist inside the trusted cwd, and native arguments are copied as a
  literal list. The native harness's own approval dialogs remain in force; Tau adds no bypass flags
  and never answers them. Saved records that carry `configurationApproved` still validate.

- [#223](https://github.com/sQVe/tau/pull/223)
  [`236a9dc`](https://github.com/sQVe/tau/commit/236a9dce9de239c880cd3ae0d1081dc942f2b836) Thanks
  [@sQVe](https://github.com/sQVe)! - Tau no longer names a model of its own. Set every model it
  uses in `~/.pi/agent/tau.json`:

  - Workers need a launch `model`, `profiles.<name>.model`, or `profiles.default.model`. Without
    one, the launch fails and names `profiles.default.model`. Workers no longer default to
    `claude-bridge/claude-opus-5-5`.
  - `bulk_read` needs `bulkRead.model`, such as
    `{"bulkRead": {"model": "openai-codex/gpt-5.6-luna"}}`. Only the user file may set it. Without a
    usable one, the session starts with `bulk_read` and its guidelines hidden, and reads are not
    clamped. `profiles.default` does not apply.
  - `TAU_DELEGATE_MODEL` is removed.

  Tau no longer sets the web answer model. Set it with `fetch.answerProvider` and
  `fetch.answerModel` in pi-web-access's `web-search.json`; without them, web answers use the
  session model. Tau still refuses an `answerModel` passed on a call when it is outside
  `allowedModels`.

- [#204](https://github.com/sQVe/tau/pull/204)
  [`ccb4d2a`](https://github.com/sQVe/tau/commit/ccb4d2ae59a3b179861f40f7c9f66baa88824129) Thanks
  [@sQVe](https://github.com/sQVe)! - Tau now provides `ask_user_question` itself instead of
  bundling `@juicesharp/rpiv-ask-user-question`. In multi-select questions, Space checks an option
  and Enter submits from any row, so the `Next` row is gone. Text typed in "Type something." is
  returned together with the checked options instead of replacing them. Previews render below the
  option list. Notes, the review tab, collapsing, the external editor, translations, and the RPC
  dialog fallback are no longer available.

- [#108](https://github.com/sQVe/tau/pull/108)
  [`40fa194`](https://github.com/sQVe/tau/commit/40fa194fb1600dc54aca6b8f54c883d2dabd8ccc) Thanks
  [@sQVe](https://github.com/sQVe)! - Workers now ask their parent for delegation instead of
  launching workers themselves. Each parent controller caps its live workers in memory, using
  `TAU_SUBAGENT_CAP` once at startup. Tau no longer saves root-tree locks or capacity reservations.
  Earlier task records with nesting metadata are skipped as retired. Task scans also skip unreadable
  or unsupported records with diagnostics, so one checkout's records cannot hide unrelated work.
  Direct task reads still report errors. Failed task preparation does not consume a worker slot.

- [#109](https://github.com/sQVe/tau/pull/109)
  [`bde3f7e`](https://github.com/sQVe/tau/commit/bde3f7efbe3032344b1d086c3fa73c3277b79260) Thanks
  [@sQVe](https://github.com/sQVe)! - Keep worker records per Tau checkout in
  `<agentDir>/tau/<checkout>/workers/`, so a record written by one checkout never breaks another
  checkout's launch, history, or status. Tau no longer reads records in `<agentDir>/tau/workers/`
  and leaves them in place.

  Non-Pi workers now report to `<cwd>/.tau/workers/<taskId>/report.md`. The `subagent` tool no
  longer takes `reportDirectory`. Tau makes sure `.tau/.gitignore` has a `*` line so `.tau/` stays
  out of Git in any repository, and refuses a symlinked `.tau/` or `.tau/workers/`.

- [#218](https://github.com/sQVe/tau/pull/218)
  [`b45c7c9`](https://github.com/sQVe/tau/commit/b45c7c95551420e381cea6a045745e1740c3aeb2) Thanks
  [@sQVe](https://github.com/sQVe)! - Build and test Tau against Pi 0.99.0. Pi now supplies
  `@earendil-works/pi-ai`, `@earendil-works/pi-coding-agent`, `@earendil-works/pi-tui`, and
  `typebox`, so Tau lists them as peer dependencies with a `*` range instead of installing its own
  copies. This removes Pi's launch warning about host-provided packages in `dependencies`.

- [#244](https://github.com/sQVe/tau/pull/244)
  [`ef052a7`](https://github.com/sQVe/tau/commit/ef052a73f746dbda2c9f33964e8a0f89e52d6fbb) Thanks
  [@sQVe](https://github.com/sQVe)! - Tau now supports Pi 1.0.0.

- [#160](https://github.com/sQVe/tau/pull/160)
  [`83b6bad`](https://github.com/sQVe/tau/commit/83b6bad65021f22f7db4217e4ec5dea12f8c4d4b) Thanks
  [@sQVe](https://github.com/sQVe)! - Run subagents only as Pi workers. Claude and GPT models still
  run as Pi workers through Pi's providers. Send work for Claude Code or Codex to that agent's
  workspace with the handoff skill.

  The `subagent` tool no longer takes `harness`, `nativeArguments`, or `permissions`. Replies always
  need a `questionId`, and `subagent_status` no longer takes `submissionId` or `readOutput`. A
  profile that sets `cli:` to anything other than `pi` now fails with a message that non-Pi workers
  are no longer supported. Saved non-Pi tasks are skipped with the same message and do not block
  other tasks.

- [#230](https://github.com/sQVe/tau/pull/230)
  [`b9be7d1`](https://github.com/sQVe/tau/commit/b9be7d172ad2d0a7ef846e786c23d0300c379517) Thanks
  [@sQVe](https://github.com/sQVe)! - The `pr-feedback` skill runs one feedback round on a GitHub
  pull request. On the user's own PR it rebases onto the base when the PR conflicts, then verifies
  unresolved review comments and failing CI checks. It fixes the valid ones, pushes once, replies,
  and resolves the threads. It reports CI failures that also fail on the base or come from outside
  the PR's changes instead of fixing them. On someone else's PR it checks whether the author fixed
  the user's comments and reports failing checks and conflicts. Drafts to people are shown before
  posting.

  The pr skill writes commit SHAs in PR bodies the same way, so they link.

- [#170](https://github.com/sQVe/tau/pull/170)
  [`a80d6b1`](https://github.com/sQVe/tau/commit/a80d6b164e9a2a04493670a4d7db6e958e27e99c) Thanks
  [@sQVe](https://github.com/sQVe)! - Add the pr skill. It creates or updates the GitHub pull
  request for the current branch. It commits the task's changes and release notes, removes added
  comments that break the coding rules, and reuses or runs a fast code review and the required
  checks. It previews the title, body, base, and draft status, and pushes or publishes only after
  approval. After publishing, it offers to request bot reviews, such as Codex.

- [#34](https://github.com/sQVe/tau/pull/34)
  [`36bdff4`](https://github.com/sQVe/tau/commit/36bdff4a20b694ac3568efbd007c8bb8bed29bbd) Thanks
  [@sQVe](https://github.com/sQVe)! - Assign clean preparation-added files to a commit group through
  the overlay before checks, review, and final approval. Show added paths separately and retain
  group ownership across the batch.

  Startup-preapproved calls stop on additions for explicit assignment in a new call. Preserve
  concurrent staging and reject candidate changes during assignment. Final commit guards remain
  enabled.

- [#209](https://github.com/sQVe/tau/pull/209)
  [`0dea779`](https://github.com/sQVe/tau/commit/0dea779ba3c1a71657dd5a982cdf9f8d426aafa9) Thanks
  [@sQVe](https://github.com/sQVe)! - Load only the instruction sets each worker profile names. A
  profile's `instruction-sets:` setting lists them from `writing`, `coding`, and `workflow`; without
  it, a worker loads all three. The bundled `scout` and `qa` profiles load `writing` and `workflow`
  and no longer receive the coding instructions. A worker appends its sets from its saved task, so a
  follow-up keeps them.

  Task records move to format 5, which saves the instruction sets. Follow-ups of older tasks get all
  three sets.

- [#216](https://github.com/sQVe/tau/pull/216)
  [`504b0ba`](https://github.com/sQVe/tau/commit/504b0babd06506c53dae9c48e24a0b83267a70f0) Thanks
  [@sQVe](https://github.com/sQVe)! - Let a worker profile load its own Pi packages. A profile's
  `packages:` setting lists Pi package sources, as `pi -e` takes them. Before it opens the pane, the
  parent installs each package into Pi's temporary cache, and the worker loads it with `-e`. The
  parent session does not load it. A package that the user or project settings already load is not
  loaded twice. A failed install stops the launch and names the package. When the worker exits
  before it is ready, the failure names the packages it loaded with `-e`.

  The bundled `qa` profile now loads `npm:pi-agent-browser-native` itself and has a description.
  Users whose parent session does not use the browser can remove the package from their settings.

  Task records move to format 6, which saves the profile packages. Follow-ups of older tasks load no
  profile packages.

- [#203](https://github.com/sQVe/tau/pull/203)
  [`3aad602`](https://github.com/sQVe/tau/commit/3aad602875116e9960c8046250f2c33fff557e93) Thanks
  [@sQVe](https://github.com/sQVe)! - Give each worker only the tools and skills its profile names.
  A profile's `tools:` setting lists its tools; without it, investigation profiles get `read` and
  `bash`, and editing profiles add `edit` and `write`. The three `subagent_*` report tools are
  always added. Workers launch with Pi's `--tools` allowlist, so no extension can activate another
  tool later, and with `--no-skills`. A profile's `skills:` setting names the skills to load. A
  worker refuses to start when a listed tool is not registered, and launch fails when a listed skill
  is not found.

  The bundled profiles name the tools their workers used. `scout` keeps the web tools and
  `bulk_read`, `worker` keeps `run_tests` and `commit`, and `qa` keeps `agent_browser` and
  `agent_browser_code`. The fixed prompt of a bundled worker's first request drops from 66k
  characters to 24k–34k.

  Task records move to format 4, which saves the tools and skills. Follow-ups of older tasks get
  their role's default tools and no skills.

- [#185](https://github.com/sQVe/tau/pull/185)
  [`8f6db0b`](https://github.com/sQVe/tau/commit/8f6db0bbfd04ccf0ab52de26b428c8bd3afa27ea) Thanks
  [@sQVe](https://github.com/sQVe)! - List every available worker profile, with the `description`
  from its frontmatter, in the `subagent` tool description. The list includes profiles in
  `<agentDir>/agents` and a trusted `.pi/agents`. Worker status and notices for a live worker now
  show its latest activity phase, progress description, update time, and token usage.

- [#12](https://github.com/sQVe/tau/pull/12)
  [`21c6605`](https://github.com/sQVe/tau/commit/21c660529c9cb522c0ed95b0bb26eeb4994f119a) Thanks
  [@sQVe](https://github.com/sQVe)! - Remove the config, workspace state, and TDD runner modules,
  which no extension imported, along with the `proper-lockfile` and `web-tree-sitter` dependencies
  and the vendored bash grammar.

  Strengthen the commit tool's staging checks. Sensitive-path patterns now match in subdirectories
  and ignore case. Compare paths relative to the repository root so the tool works from a
  subdirectory. Use `--literal-pathspecs` to prevent arguments from being read as globs. Check the
  staged set after staging and after the commit. This prevents directory arguments or pre-commit
  hooks from including files nobody named.

  Replace the tree-sitter commit guard with a single pattern that also catches environment prefixes,
  wrappers, `commit-tree`, and shell-escaped spellings, while leaving paths under `commit/` alone.

- [#131](https://github.com/sQVe/tau/pull/131)
  [`b446ab0`](https://github.com/sQVe/tau/commit/b446ab09e68ec9021a1e606a6f8a270d9037324d) Thanks
  [@sQVe](https://github.com/sQVe)! - Let herdr manage pane sizes after worker placement. Workers
  use a background tab when an existing pane cannot split usefully, rather than resizing earlier
  splits. History lists saved tasks only, without discovering native-only sessions. Show elapsed
  time in compact worker rows and remove placeholder report sections from the history view.

- [#74](https://github.com/sQVe/tau/pull/74)
  [`3ee3d7a`](https://github.com/sQVe/tau/commit/3ee3d7a70d82ff56ff92ca0ca851c3c3db91ceed) Thanks
  [@sQVe](https://github.com/sQVe)! - Show subagent results and notices as readable lines instead of
  raw JSON. Each status, reply, and history result uses the same state icons and wording, with
  worker names, local deadlines, and evidence errors. Expanded rows (ctrl+o) show the full task ID,
  the deadline enforcement, the report summary and evidence, and the shortened records and session
  paths. Notices render the same way, and results saved before this change keep Pi's default
  rendering.

  History distinguishes loaded rows hidden by collapse from matches on another page. Expanded
  history shows the next offset when another page is available. Reply guidance clarifies that
  `notResent` does not confirm the original Pi delivery.

- [#115](https://github.com/sQVe/tau/pull/115)
  [`7055fb8`](https://github.com/sQVe/tau/commit/7055fb8df2ede757a93f9fb278c55339a3e19688) Thanks
  [@sQVe](https://github.com/sQVe)! - Use saved task records and herdr's live sessions to decide
  whether a worker can receive a follow-up. Ignore old claim files. Keep successor task IDs in
  status and history, and allow retries after confirmed cleanup before dispatch, acceptance, or a
  report.

- [#186](https://github.com/sQVe/tau/pull/186)
  [`da249d0`](https://github.com/sQVe/tau/commit/da249d03af6ad14fba59c77cabea6780ca79b0fd) Thanks
  [@sQVe](https://github.com/sQVe)! - Deliver worker replies through the task records instead of
  typing into the worker pane. `subagent_reply` saves the reply, and the waiting worker reads it,
  saves its acknowledgement, and continues. The reply receipt drops `delivery` and `deliveryError`;
  `workerAcknowledged` and `subagent_status` with `questionId` still show whether the worker took
  the reply. A reply saved after the worker stopped waiting stays unacknowledged.

- [#113](https://github.com/sQVe/tau/pull/113)
  [`238d924`](https://github.com/sQVe/tau/commit/238d924a07dbb2becb90b19f5e6e77927b9d667a) Thanks
  [@sQVe](https://github.com/sQVe)! - Workers no longer hold a capacity slot after cleanup ends
  unconfirmed. Their records and recovery references remain available for manual cleanup. Terminal
  identity checks still protect input and pane closure.

- [#98](https://github.com/sQVe/tau/pull/98)
  [`b165bfc`](https://github.com/sQVe/tau/commit/b165bfc9a3001b1fbf6f1c1a006ce80cb94f4fbc) Thanks
  [@sQVe](https://github.com/sQVe)! - Remove comment review from the `commit` tool. Git hooks are
  now the only commit gate, and the tool no longer accepts `commentDispute` or reports a review.

- [#110](https://github.com/sQVe/tau/pull/110)
  [`69d4002`](https://github.com/sQVe/tau/commit/69d4002dfe16ddaa6efa592dcf567eeb91276283) Thanks
  [@sQVe](https://github.com/sQVe)! - The same parent Pi session can reattach to workers after a
  restart when herdr confirms their saved identity. Reattached workers keep their original deadline.
  Cancellation can also use saved ownership when reattachment fails, without sending input to a
  changed worker. Earlier task records with controller-instance ownership are skipped as retired.

  Expired saved tasks get one cleanup attempt using their original cancellation budget, without
  extending worker work.

  Reattachment respects the parent's live-worker cap, and shutdown stops workers whose reattachment
  checks are still pending. Workers waiting for a reply survive a parent crash until the original
  deadline, while a clean parent close still ends the wait.

- [#36](https://github.com/sQVe/tau/pull/36)
  [`1a7a27c`](https://github.com/sQVe/tau/commit/1a7a27cec9946a0a9e3edf8bb5c9e0d0037452cd) Thanks
  [@sQVe](https://github.com/sQVe)! - Add snippets for pushing back on claims, ideas, and decisions,
  drafting messages in the conversation, and explaining a change to its readers. Strengthen
  verification instructions to compare before and after, separate measurements from estimates, and
  test real user flows.

- [#70](https://github.com/sQVe/tau/pull/70)
  [`b0823bf`](https://github.com/sQVe/tau/commit/b0823bfba99e5d3509d45babb258e573b49132af) Thanks
  [@sQVe](https://github.com/sQVe)! - Show test durations in `run_tests`. A focused run shows the
  duration of each selected test. A full run lists only tests that take over 1000 ms, slowest first,
  and skips `.integration.` files.

- [#55](https://github.com/sQVe/tau/pull/55)
  [`4ada8a9`](https://github.com/sQVe/tau/commit/4ada8a93f4c2f00565f3fcd0cea7f2c4b5ac2a30) Thanks
  [@sQVe](https://github.com/sQVe)! - Bulk reads use their own model, independently of Pi's session
  model. Invalid settings and model failures return errors without switching models.

  Remove `TAU_BULK_READ_MODEL`. Set `bulkRead.model` in `~/.pi/agent/tau.json` instead.

- [#249](https://github.com/sQVe/tau/pull/249)
  [`dfc474d`](https://github.com/sQVe/tau/commit/dfc474d0e6f92e03da8771296c6333a6345a335d) Thanks
  [@sQVe](https://github.com/sQVe)! - Rework the prompt snippets for `#` autocomplete into short,
  single-purpose instructions that you combine in one message, such as
  `#evidence #no-changes #wait`. Give them short ids that are easy to type, and add `#options`,
  `#minimal`, `#tdd`, `#measure`, `#edge-cases`, `#standalone`, and `#visualize`. List snippets by
  id, and drop the `order` field.

- [#62](https://github.com/sQVe/tau/pull/62)
  [`1c8753a`](https://github.com/sQVe/tau/commit/1c8753a3c6d6401cfacd6ce05711cd2f3d56b3e8) Thanks
  [@sQVe](https://github.com/sQVe)! - Share foreground space roughly equally between the parent and
  workers by adjusting only unchanged Tau-created splits. Keep replacement workers roughly equally
  sized after verified owned cleanup. Group background workers into inspectable tabs without a fixed
  worker count. Preserve focus, manual split ratios, and unrelated panes. Use a separate tab when
  the parent cannot share useful space.

  Follow stable terminal identity across workspace moves for cancellation and owned cleanup. Refuse
  missing or ambiguous ownership, and abandon placement when the inspected layout changes. Preserve
  confirmed pane references when cancellation interrupts layout inspection.

- [#221](https://github.com/sQVe/tau/pull/221)
  [`99dd64a`](https://github.com/sQVe/tau/commit/99dd64a9875b4798b5a4c1fdddc6f0edbb90081b) Thanks
  [@sQVe](https://github.com/sQVe)! - Every Tau skill now has a `/<name>` command, such as `/pr`,
  `/handoff`, and `/worktree`. Each command runs its skill, so skills work when Pi's `/skill:<name>`
  commands are turned off.

- [#232](https://github.com/sQVe/tau/pull/232)
  [`daaea2d`](https://github.com/sQVe/tau/commit/daaea2d12223ff193a94e0ed465bb04f3ce26671) Thanks
  [@sQVe](https://github.com/sQVe)! - Skills can name the actions they must own in
  `metadata.required-for` in their frontmatter. Tau adds one line per such skill to the system
  prompt, so the agent uses the skill even when the action is a step in its own plan. The `pr`,
  `pr-feedback`, `update-branch`, `worktree`, and `handoff` skills now declare their actions. Tau
  refuses to load when a `required-for` value is empty or not a string, or when a Tau skill file has
  broken frontmatter, and it names the skill file.

- [#233](https://github.com/sQVe/tau/pull/233)
  [`da66c44`](https://github.com/sQVe/tau/commit/da66c44e8123d4468315b88dbce6a4dc8883417b) Thanks
  [@sQVe](https://github.com/sQVe)! - The `slice` skill splits an agreed design into ordered,
  PR-sized slice tickets in Linear, under a container ticket when there is more than one slice. It
  shows the layout, new design choices, and every Linear write for approval before it writes
  anything. A later run shows plan changes as a new preview.

- [#247](https://github.com/sQVe/tau/pull/247)
  [`09a30e4`](https://github.com/sQVe/tau/commit/09a30e4da9067eec23854ebc94e883b2bd15a83a) Thanks
  [@sQVe](https://github.com/sQVe)! - Add prompt snippets from the editor's autocomplete. Type `#`
  to list all snippets, and type a few letters to narrow the list by name and description. A preview
  above the editor shows the text of the selected snippet. Press Tab or Enter to replace the `#`
  text with the snippet text, which you can edit before sending. Pi sends exactly what the editor
  shows, and history recalls it.

- [#234](https://github.com/sQVe/tau/pull/234)
  [`b74de76`](https://github.com/sQVe/tau/commit/b74de76cb1d685a8e22d8edf47cbcdc92ce32ff0) Thanks
  [@sQVe](https://github.com/sQVe)! - Add a `stack` skill that detects, switches, restacks, and
  pushes stacked pull requests with `gh stack`. In a stack, `pr-feedback` asks which PR to handle,
  switches to it, restacks the branches above, and pushes the stack once. It compares failing checks
  with the trunk and the PRs below instead of the parent branch. `update-branch` restacks with
  `gh stack rebase`, and `pr` adds new PRs to the stack with `gh stack link`.

- [#34](https://github.com/sQVe/tau/pull/34)
  [`36bdff4`](https://github.com/sQVe/tau/commit/36bdff4a20b694ac3568efbd007c8bb8bed29bbd) Thanks
  [@sQVe](https://github.com/sQVe)! - Support optional `checkMessage` argv and
  `hooks: "run" | "skip"` in root `tau.json`. The staged candidate selects both; hooks default to
  run. Message checks receive a temporary full-message file path and run against staged tools.
  Message edits rerun message validation without repeating preparation, project checks, or comment
  review. Failed checks cannot be waived; checker mutations stop the group. Missing message checks
  are reported unavailable.

  Preserve normalized message bytes with `git commit --cleanup=verbatim -F`. Reject NUL and undo
  commits whose hooks rewrite the checked message. Explicit staged hook bypass applies only to Tau's
  final commit, without changing human hooks or configuration. Retain review, TDD, and final
  content/path guards. Report cleanup failures without losing completed commit hashes or primary
  errors.

- [#34](https://github.com/sQVe/tau/pull/34)
  [`36bdff4`](https://github.com/sQVe/tau/commit/36bdff4a20b694ac3568efbd007c8bb8bed29bbd) Thanks
  [@sQVe](https://github.com/sQVe)! - Run configured commit preparation once per executed group
  after staging, then restage requested files before checks and review. Preserve prior staging and
  working recovery data. Stop on ownership conflicts or unassigned generated changes instead of
  accepting extra paths. Configured preparation disables speculative reviews and later-group
  approve-all reuse. Recovery requires a supported local POSIX checkout and covers up to 100 MiB of
  tracked and nonignored untracked working data. Git hooks and post-commit guards remain enabled.

- [#238](https://github.com/sQVe/tau/pull/238)
  [`874c092`](https://github.com/sQVe/tau/commit/874c092e34c5711caf55da288d33ece2ca64b6aa) Thanks
  [@sQVe](https://github.com/sQVe)! - The `start-slice` skill starts one slice of a planned design.
  It picks the next slice from order, dependencies, and merge state, then previews the branch, its
  base, and the agent tickets for one approval. After approval it creates the branch and the agent
  tickets, and hands the work to workers. Set the Linear team for agent tickets with
  `slice.agentTeam` in `~/.pi/agent/tau.json`; the manager prompt names it.

- [#27](https://github.com/sQVe/tau/pull/27)
  [`fbd8fa6`](https://github.com/sQVe/tau/commit/fbd8fa6d379c3fe77e5251b4c57146cd5ed57168) Thanks
  [@sQVe](https://github.com/sQVe)! - Replace Pi's terminal footer with one line showing the
  directory, branch, dirty marker, cost, context usage, model, and thinking level. The right group
  truncates first on narrow terminals. Use a muted Latte palette with a dim gray directory, teal
  branch, and unchanged terminal background. Strip terminal controls from displayed names. Extension
  statuses no longer appear in the footer. Use `run_tests` for test outcomes, freshness, and
  advisory TDD hints.

- [#168](https://github.com/sQVe/tau/pull/168)
  [`6eceb4d`](https://github.com/sQVe/tau/commit/6eceb4d555029bddc3262b0745a51fb2bc198342) Thanks
  [@sQVe](https://github.com/sQVe)! - Read advisory TDD config from a `tdd` block in
  `~/.pi/agent/tau.json`, overridden by a trusted repository's `.pi/tau.json`. It can set
  `productionGlobs`, `testGlobs`, `testSupportGlobs`, `excludedGlobs`, and `verificationArgv`. Each
  set field replaces the earlier value, and missing files keep the defaults. A malformed file pauses
  hints with an error that names the file and field, and `run_tests` fails instead of falling back.
  Edits and commit checks are never blocked. Each `run_tests` result shows every effective value and
  where it came from.

- [#26](https://github.com/sQVe/tau/pull/26)
  [`6917c97`](https://github.com/sQVe/tau/commit/6917c97c58cc15cfb68f34ab2ed87b014fc30819) Thanks
  [@sQVe](https://github.com/sQVe)! - Allow one TDD behavior to name several tests. Each selected
  test must fail uniquely to establish observed RED. Focused passes suggest full verification.
  Changed inputs make results stale without blocking edits, and a full pass starts the next cycle.
  The `behavior` label no longer forms part of the behavior's identity.

  Production edits, including new empty modules, do not require TDD permission. Run Vitest with Node
  when Pi is a compiled executable.

  Keep the TDD skill focused on the test cycle, outcomes, freshness, and advisory hints.

  Run the root `package.json` check script on each staged candidate before commit approval. Failed
  checks and check-time changes to tracked files block the commit. Use installed root dependencies;
  do not install packages. Report missing check scripts as unavailable instead of treating them as a
  passing check.

- [#70](https://github.com/sQVe/tau/pull/70)
  [`b0823bf`](https://github.com/sQVe/tau/commit/b0823bfba99e5d3509d45babb258e573b49132af) Thanks
  [@sQVe](https://github.com/sQVe)! - Hint when a focused test reaches RED through a thrown
  `TypeError`, `ReferenceError`, `SyntaxError`, or missing module instead of a failed assertion. The
  run still counts as RED.

- [#2](https://github.com/sQVe/tau/pull/2)
  [`122a069`](https://github.com/sQVe/tau/commit/122a069d29674765e3643fa69f2e6623547a1773) Thanks
  [@sQVe](https://github.com/sQVe)! - Put application code under `src/` and tighten oxlint and oxfmt
  rules. Add the ast-grep `types-before-runtime-code` rule. Set up ADRs 0001-0004,
  policy/guide/foundation templates, and writing rules.

- [#251](https://github.com/sQVe/tau/pull/251)
  [`4a63519`](https://github.com/sQVe/tau/commit/4a63519c3ba908a06dfae04870fd00b4357e14ad) Thanks
  [@sQVe](https://github.com/sQVe)! - The `tracker` skill writes Linear tickets by one set of rules.
  It has a template for each ticket type, routes each ticket to its team and project, and searches
  for an open duplicate before it creates one. Starting a slice moves it to In Progress; no skill
  makes any other status change. The `slice`, `start-slice`, `pr`, and `pr-feedback` skills follow
  it when they write to Linear.

  `slice.agentTeam` is now `tracker.agentTeam` in `~/.pi/agent/tau.json`, and a config that still
  sets `slice` is an error. Each repository also needs a `tracker.repositories` entry keyed by its
  `origin` remote's `owner/name`, with its team and an optional project:

  ```json
  {
    "tracker": {
      "agentTeam": "AI",
      "repositories": { "sQVe/tau": { "team": "ME", "project": "Tau" } }
    }
  }
  ```

- [#241](https://github.com/sQVe/tau/pull/241)
  [`fab0b86`](https://github.com/sQVe/tau/commit/fab0b869c4c560098f38fef2b4848a234462f1e4) Thanks
  [@sQVe](https://github.com/sQVe)! - Replace the `triage-findings` prompt snippet with a
  `triage-findings` skill. Start it with `/skill:triage-findings` when you want the agent to act on
  review findings or comments. It keeps the same rules and the same report headings: Fixed, Not
  worth changing, Incorrect, Blocked, then Checks.

- [#177](https://github.com/sQVe/tau/pull/177)
  [`b615379`](https://github.com/sQVe/tau/commit/b615379d2c298c269dc2344a8907511461b93aa0) Thanks
  [@sQVe](https://github.com/sQVe)! - Trim worker surface that carried no information.
  `subagent_reply` no longer takes `scopeUnchanged`, and `subagent_follow_up` no longer takes
  `settingsUnchanged`. The `subagent` description drops its state legend. Workers no longer save a
  `notified` event; saved tasks that still have one read as before. A profile that sets
  `session-mode` or `permissions` now fails as an unsupported setting.

  Workers now refuse `/new`, `/resume`, and `/fork`, so a worker stays in the session its task is
  bound to.

- [#23](https://github.com/sQVe/tau/pull/23)
  [`bb91ea3`](https://github.com/sQVe/tau/commit/bb91ea3bf59c61e0fcd8454453d3e7c23d1f8b05) Thanks
  [@sQVe](https://github.com/sQVe)! - Navigate Tau's menus with vim keys. `j` and `k` move, `g` and
  `G` jump to the ends, in the commit approval list and the comment review report. The arrow keys,
  `home`, and `end` keep working. The commit overlay's Skip shortcut moves from `k` to `x`, since
  `k` now means up.

- [#211](https://github.com/sQVe/tau/pull/211)
  [`4d08d15`](https://github.com/sQVe/tau/commit/4d08d15e8634105d1ee06d13938c379c88f4b01f) Thanks
  [@sQVe](https://github.com/sQVe)! - Update the bundled `pi-web-access` to 0.33.0 and load its
  compiled bundle. Parent sessions now start with only `web_enable`, which turns on the web tools
  when the model needs them. To keep them active from the first turn, set
  `"toolActivation": "eager"` in the `web-search.json` pi-web-access already reads:
  `~/.pi/agent/web-search.json`, or `~/.pi/web-search.json` when only that one exists. Workers whose
  profile lists web tools, such as `scout`, still get them active from the start.

- [#24](https://github.com/sQVe/tau/pull/24)
  [`10b603e`](https://github.com/sQVe/tau/commit/10b603e91fd609ac71aa5ec779e81d5a15190971) Thanks
  [@sQVe](https://github.com/sQVe)! - Bundle the `pi-web-access` package so Pi loads its
  `web_search` and `fetch_content` tools with Tau. Tau checks at session start that both tools are
  registered and reports an extension error when either is missing. TDD observations do not restrict
  either tool.

- [#99](https://github.com/sQVe/tau/pull/99)
  [`2bab28b`](https://github.com/sQVe/tau/commit/2bab28b942315b1518701804fea2116893c9c696) Thanks
  [@sQVe](https://github.com/sQVe)! - Record Pi worker activity, selected model, and task-local
  usage without polling transcripts. Workers can publish short phase descriptions with
  `subagent_progress`. These updates do not wake the parent or extend the task deadline.

- [#223](https://github.com/sQVe/tau/pull/223)
  [`236a9dc`](https://github.com/sQVe/tau/commit/236a9dce9de239c880cd3ae0d1081dc942f2b836) Thanks
  [@sQVe](https://github.com/sQVe)! - Set worker models in `~/.pi/agent/tau.json` with `profiles`,
  such as `{"profiles": {"scout": {"model": "openai-codex/gpt-6.1-sol"}}}`. `profiles.default`
  applies to every profile without its own entry. A launch `model` overrides both. A repository
  `.pi/tau.json` that sets `profiles` is an error.

  Profile files no longer accept `model:`. A profile file that sets it stops loading until you move
  the model into `tau.json`. `TAU_SUBAGENT_MODEL` is removed.

  The `subagent` tool description now lists the models the manager may pass and each profile's
  default.

- [#153](https://github.com/sQVe/tau/pull/153)
  [`df01771`](https://github.com/sQVe/tau/commit/df01771abde19b9fda6d50b4263e5cab51ac31fe) Thanks
  [@sQVe](https://github.com/sQVe)! - Show at most one worker beside each parent. Editing workers
  default to the foreground and investigation workers to the background worker tab. Further
  foreground requests run in the background, and the launch result reports where each worker runs
  and why.

- [#155](https://github.com/sQVe/tau/pull/155)
  [`c857d9b`](https://github.com/sQVe/tau/commit/c857d9bd19efb3501fbfd9830f2c41292e5281c8) Thanks
  [@sQVe](https://github.com/sQVe)! - Load workflow instructions for how agents carry out a task,
  apart from the coding and writing instructions. They tell agents to keep check output instead of
  rerunning checks, never discard uncommitted changes they did not make, and run commands that never
  wait for input. Duplicated rules in the coding and writing instructions are trimmed.

- [#112](https://github.com/sQVe/tau/pull/112)
  [`97e45a7`](https://github.com/sQVe/tau/commit/97e45a7fe2acbd3e15cd803969d4f1c5ad03fa5b) Thanks
  [@sQVe](https://github.com/sQVe)! - Add a `worktree` skill that creates or opens a Grove worktree
  in Herdr for a ticket or task, and an `update-branch` skill that rebases onto the base branch,
  resolves conflicts, and pushes with a lease only when asked to update the PR. `/bro <topic>` now
  explains that topic in plain language instead of restating the last response.

### Patch Changes

- [#120](https://github.com/sQVe/tau/pull/120)
  [`f6bc3ad`](https://github.com/sQVe/tau/commit/f6bc3ade116bb800aa8ade9c4a052618de7f9c34) Thanks
  [@sQVe](https://github.com/sQVe)! - Mark every Proposed ADR as Accepted. All of them are
  implemented, including ADR 0043 after its six cuts.

- [#58](https://github.com/sQVe/tau/pull/58)
  [`ced5e46`](https://github.com/sQVe/tau/commit/ced5e46938781f085ac0efcbf0ff34823a6cac44) Thanks
  [@sQVe](https://github.com/sQVe)! - Recommend full-suite verification after every fresh focused
  pass, including regression checks and session handoffs without observed RED. Keep stale and
  unknown input warnings first. Missing-RED edit reminders remain advisory; there is no need to
  recreate RED after implementation.

- [#77](https://github.com/sQVe/tau/pull/77)
  [`76a04c0`](https://github.com/sQVe/tau/commit/76a04c061c86a41e54844cc078eddd03e593eb83) Thanks
  [@sQVe](https://github.com/sQVe)! - Deliver root worker notices to an active parent at the next
  steering point instead of after its final answer. An idle parent still starts a turn, and question
  notices keep steering.

- [#76](https://github.com/sQVe/tau/pull/76)
  [`b9ef216`](https://github.com/sQVe/tau/commit/b9ef216f1a89340532a1a11a63d62ea949ff7c85) Thanks
  [@sQVe](https://github.com/sQVe)! - Make comment review policy findings advisory. Only inaccurate
  comments block a commit, unless the verifier rejects them.

- [#57](https://github.com/sQVe/tau/pull/57)
  [`fc321ce`](https://github.com/sQVe/tau/commit/fc321ce27a7f08df9618c0b2cba20fdb653a00f7) Thanks
  [@sQVe](https://github.com/sQVe)! - Tighten triage, pane reading, verification, and interview
  snippets to clarify scope, sources, and approval. Add "Check the agreed plan" to compare ticket
  requirements with the implementation and recent decisions before proposing work.

- [#133](https://github.com/sQVe/tau/pull/133)
  [`1504fbc`](https://github.com/sQVe/tau/commit/1504fbca805aa71c27ad1832966c858736d3ae15) Thanks
  [@sQVe](https://github.com/sQVe)! - Keep agents from working in a bare repository root. The system
  prompt points them to the worktree and handoff skills, and `write`, `edit`, `subagent`, and
  `subagent_follow_up` are refused there.

- [#145](https://github.com/sQVe/tau/pull/145)
  [`b083501`](https://github.com/sQVe/tau/commit/b08350178d7e7be177b04a5e954c04a63109a392) Thanks
  [@sQVe](https://github.com/sQVe)! - Stop refusing tools in a bare repository root. The system
  prompt rule remains and now allows writing handoff messages under `.tau/handoffs`, so a manager in
  the root can hand off work.

- [#67](https://github.com/sQVe/tau/pull/67)
  [`00e4b2e`](https://github.com/sQVe/tau/commit/00e4b2e9823356d161f8815a6dbad2b3f322d61e) Thanks
  [@sQVe](https://github.com/sQVe)! - Review large commits in several bounded comment review calls
  instead of rejecting them, and drop the 300-file limit. Commits that change submodules or delete
  files no longer fail review.

- [#254](https://github.com/sQVe/tau/pull/254)
  [`0938b05`](https://github.com/sQVe/tau/commit/0938b05473b1d8c1c5a9ee88bba718061d0d144f) Thanks
  [@sQVe](https://github.com/sQVe)! - `bro` now asks what to explain when there is no earlier
  response. `diagram` asks when the topic is unclear, stops when it cannot read the code, names Pi's
  label widths, and offers the nearest supported type instead of drawing an unsupported one.

- [#43](https://github.com/sQVe/tau/pull/43)
  [`e3c093f`](https://github.com/sQVe/tau/commit/e3c093f327c775bf919bb55277b19eed1e53032a) Thanks
  [@sQVe](https://github.com/sQVe)! - Reject bulk-read requests above the model's context-based
  limit, which reserves the output allowance and ignores skipped binary files, before calling the
  provider, while keeping read trimming enabled. Explicitly allow one retry for bulk-read requests
  and disable prompt-cache retention where the provider supports it.

- [#254](https://github.com/sQVe/tau/pull/254)
  [`0938b05`](https://github.com/sQVe/tau/commit/0938b05473b1d8c1c5a9ee88bba718061d0d144f) Thanks
  [@sQVe](https://github.com/sQVe)! - Make the `bro` and `diagram` skills clearer and shorter.

- [#71](https://github.com/sQVe/tau/pull/71)
  [`8b2f55c`](https://github.com/sQVe/tau/commit/8b2f55c431788bb9866d230e9f31e3d6d47362fa) Thanks
  [@sQVe](https://github.com/sQVe)! - Clarify coding instructions for helper reuse, error reporting,
  and intermediate variables. Replace vague wording and make the naming example follow the rule
  against abbreviations. Treat size thresholds as review guidance and keep related control flow
  together when a split would make it harder to trace.

- [#34](https://github.com/sQVe/tau/pull/34)
  [`36bdff4`](https://github.com/sQVe/tau/commit/36bdff4a20b694ac3568efbd007c8bb8bed29bbd) Thanks
  [@sQVe](https://github.com/sQVe)! - Simplify commit guidance while preserving grouping, approval,
  and retry safeguards. Stop on pending recovery before interpreting a clean working tree as
  success.

- [#257](https://github.com/sQVe/tau/pull/257)
  [`e3016b9`](https://github.com/sQVe/tau/commit/e3016b9b463d0c932e321124927222bc1e5b8f19) Thanks
  [@sQVe](https://github.com/sQVe)! - Make the handoff, worktree, and commit skills clearer and
  shorter. The handoff skill now reads the manager pane and asks the user when the manager pane is
  not at its shell prompt. After a stalled send, it reads the receiver once and never sends again.
  If the message did not show, it reports uncertain delivery and stops. It reports any other send
  error and stops. The commit skill unstages only staging that the agent or the user created.

- [#255](https://github.com/sQVe/tau/pull/255)
  [`dc972b7`](https://github.com/sQVe/tau/commit/dc972b7fb8b4c4bcf0dded641c1b6ed1d59e6429) Thanks
  [@sQVe](https://github.com/sQVe)! - Make the slice, start-slice, and tracker skills clearer and
  shorter. After a container or one-slice ticket create shows no identifier, the slice skill now
  searches the team before a retry, and saves a container it finds. The start-slice skill now adds a
  `start.md` row for an existing agent ticket that has none and fits the agent team route.

- [#258](https://github.com/sQVe/tau/pull/258)
  [`7834b1b`](https://github.com/sQVe/tau/commit/7834b1b5011014d843d228670eaf3bcdc1a753ef) Thanks
  [@sQVe](https://github.com/sQVe)! - Make the pr-feedback, update-branch, and stack skills clearer
  and shorter. pr-feedback now skips the rebase only when `mergeable` stays `UNKNOWN`, and reports a
  failing check's cause only when known. update-branch asks for an unclear target and notes the
  remote tip when it resumes a rebase, so the push has a lease. stack fetches before the
  remote-history check that runs before sync. That check now compares against the tip from before
  the first rebase since the branch's last push, and lets a branch that is only behind its remote
  fast-forward instead of stopping.

- [#256](https://github.com/sQVe/tau/pull/256)
  [`111b542`](https://github.com/sQVe/tau/commit/111b542bb16a28d5647b8dbec179a63a706b7423) Thanks
  [@sQVe](https://github.com/sQVe)! - Make the code-review, triage-findings, and tdd skills clearer.
  The code-review freshness check now applies only the exit-status and error-file checks from the
  capture step. An empty recheck no longer stops the review; a failed check reports freshness as
  unknown.

- [#36](https://github.com/sQVe/tau/pull/36)
  [`1a7a27c`](https://github.com/sQVe/tau/commit/1a7a27cec9946a0a9e3edf8bb5c9e0d0037452cd) Thanks
  [@sQVe](https://github.com/sQVe)! - Clarify interview questions and continue until the work is
  clear. Broaden pane reading to anything the other panes hold about the task, and rename that
  snippet to "Read other panes". Rename the review snippet to "Investigate, don't change", and give
  triage results a fixed format.

- [#47](https://github.com/sQVe/tau/pull/47)
  [`fe6a892`](https://github.com/sQVe/tau/commit/fe6a892e87612b9382f009e1c7a1cd133c4b57da) Thanks
  [@sQVe](https://github.com/sQVe)! - Clarify writing rules for user steps, interrupted work,
  requests for input, and failure reports. Use action-first procedural instructions and explain
  unfamiliar technical terms briefly.

- [#205](https://github.com/sQVe/tau/pull/205)
  [`c31d147`](https://github.com/sQVe/tau/commit/c31d14783d3f02fdda456d6913041169aaf667d7) Thanks
  [@sQVe](https://github.com/sQVe)! - Add four coding rules: question whether a change needs to
  exist, prefer deleting code, use the standard library or installed dependencies before adding one,
  and fix bugs at the shared root cause.

- [#48](https://github.com/sQVe/tau/pull/48)
  [`c315245`](https://github.com/sQVe/tau/commit/c31524583905da803fb5f83fece6e28aadb3e917) Thanks
  [@sQVe](https://github.com/sQVe)! - Stop before restaging when preparation leaves changed output
  only in its private index. Retain that output under a recovery ref for inspection, including
  staged-only deletions and output from failed or cancelled preparation. Reject failed message
  checks before comment review, and report reviewer failures separately from comment findings.
  Remove the unused preparationAddedFiles result field.

- [#26](https://github.com/sQVe/tau/pull/26)
  [`6917c97`](https://github.com/sQVe/tau/commit/6917c97c58cc15cfb68f34ab2ed87b014fc30819) Thanks
  [@sQVe](https://github.com/sQVe)! - Return cancellation when a commit's project check is aborted.
  Use a junction to share candidate dependencies on Windows, and preserve tracked `node_modules`
  content in the candidate checkout.

  Guard relative writes from a symlinked working directory against its canonical path. Discover
  `nodejs` on PATH when Pi runs as a compiled executable. Clarify that TDD behavior labels may
  change while test names and files stay fixed through the cycle.

- [#236](https://github.com/sQVe/tau/pull/236)
  [`5821baa`](https://github.com/sQVe/tau/commit/5821baafbc7273932b166bd46d37bf973d06c27e) Thanks
  [@sQVe](https://github.com/sQVe)! - Keep pull request bodies from the `pr` skill short: state the
  change, say why it is needed and what the diff cannot show, and leave out what the diff or commit
  messages already show.

- [#82](https://github.com/sQVe/tau/pull/82)
  [`dd8e9f7`](https://github.com/sQVe/tau/commit/dd8e9f74423c36dcf368547d654459fe1c138d0e) Thanks
  [@sQVe](https://github.com/sQVe)! - Allow a conditional spread for optional object properties in
  the coding instructions, and build lists with optional items in steps.

- [#89](https://github.com/sQVe/tau/pull/89)
  [`53bfe06`](https://github.com/sQVe/tau/commit/53bfe06eea8db38bbd73d57aee3225cec6d7b814) Thanks
  [@sQVe](https://github.com/sQVe)! - Explain cross-worktree refusals. Subagent launches outside the
  session cwd point to the agent already running there. Commit paths outside the session cwd, and
  commits from a folder that is not a Git work tree, say to commit from a session in the owning
  worktree. When Vitest lookup fails, `run_tests` says tests run from the session cwd and names the
  package root of requested files that lie outside it.

- [#85](https://github.com/sQVe/tau/pull/85)
  [`78f42c4`](https://github.com/sQVe/tau/commit/78f42c49cd2df789b0c0d182be869538fe97f13a) Thanks
  [@sQVe](https://github.com/sQVe)! - Worker contracts define success, failure, and incomplete, and
  say that remaining steps are not a blocker. Named tests, docs, and checks count as assigned work.
  The missing-report reminder no longer tells a worker to stop starting work.

- [#37](https://github.com/sQVe/tau/pull/37)
  [`3ce3826`](https://github.com/sQVe/tau/commit/3ce3826a8830d3710b5f521e6b57c4c40fffa04f) Thanks
  [@sQVe](https://github.com/sQVe)! - Keep documents focused on their reader and question. Follow
  repository guidance for each document type instead of creating documents just because code
  changed.

- [#81](https://github.com/sQVe/tau/pull/81)
  [`6b29208`](https://github.com/sQVe/tau/commit/6b29208c8570b062155c0f2ea20c53f7ce6bf09c) Thanks
  [@sQVe](https://github.com/sQVe)! - Refuse new worker launches while shutdown cleanup runs.
  Recover pending generic worker starts within the cleanup budget before stopping them, and retain
  capacity when ownership cannot be verified.

- [#147](https://github.com/sQVe/tau/pull/147)
  [`9387b36`](https://github.com/sQVe/tau/commit/9387b36743b2ea13ef2b56ddd4996e507decdcab) Thanks
  [@sQVe](https://github.com/sQVe)! - Tell agents to drop backwards compatibility by default: update
  the callers and delete the old path. Ask first when a published package, API, or CLI, a user-owned
  config file, or saved data may depend on the old surface.

- [#78](https://github.com/sQVe/tau/pull/78)
  [`48ce67d`](https://github.com/sQVe/tau/commit/48ce67dff4a7ea0dafd5c2d39148e57008d13c89) Thanks
  [@sQVe](https://github.com/sQVe)! - Fix Pi worker startup when multiple CC Safety Net
  installations register the same command. Keep every configured integration and require the saved
  safety extension's exact source path.

- [#58](https://github.com/sQVe/tau/pull/58)
  [`ced5e46`](https://github.com/sQVe/tau/commit/ced5e46938781f085ac0efcbf0ff34823a6cac44) Thanks
  [@sQVe](https://github.com/sQVe)! - Show new edit/write TDD hints as nonblocking info
  notifications in Pi UI sessions. Keep the hint in agent-visible result text. Existing
  deduplication still prevents repeated notices, and headless sessions do not notify.

- [#81](https://github.com/sQVe/tau/pull/81)
  [`6b29208`](https://github.com/sQVe/tau/commit/6b29208c8570b062155c0f2ea20c53f7ce6bf09c) Thanks
  [@sQVe](https://github.com/sQVe)! - Reject empty and whitespace-only worker bash commands before
  Safety Net. Ask the worker to correct the command and continue. Real commands still pass unchanged
  to Safety Net.

- [#141](https://github.com/sQVe/tau/pull/141)
  [`ea42849`](https://github.com/sQVe/tau/commit/ea428491b58137d318be16d3d3b2f932c7772610) Thanks
  [@sQVe](https://github.com/sQVe)! - Block only `git commit` commands the shell would run. Text in
  quoted arguments, comments, and heredoc bodies no longer triggers the bash commit guard, so
  `gh pr create --body` text and scripts that mention `git commit` pass. Chains, pipelines,
  subshells, substitutions, command prefixes, and text passed to a shell such as `sh -c` or `| bash`
  still block. Commands that do not parse fall back to the previous stricter match.

- [#60](https://github.com/sQVe/tau/pull/60)
  [`bbb1155`](https://github.com/sQVe/tau/commit/bbb1155c04269b752f25eea5554e9aca35376336) Thanks
  [@sQVe](https://github.com/sQVe)! - Make `/commit` send the commit skill's instructions to the
  model. It used to send the bare `/skill:commit` text.

- [#4](https://github.com/sQVe/tau/pull/4)
  [`abf7b91`](https://github.com/sQVe/tau/commit/abf7b91dc7f3adab53adb92e3ece6af8ab8e1ae1) Thanks
  [@sQVe](https://github.com/sQVe)! - Fix the Changesets release flow so merging the release PR
  creates a tagged GitHub Release for the private package.

- [#5](https://github.com/sQVe/tau/pull/5)
  [`16ab38d`](https://github.com/sQVe/tau/commit/16ab38d1cc0d19cf92614af7e3f1057a1e9ac40b) Thanks
  [@sQVe](https://github.com/sQVe)! - Improve commit failure diagnostics by including trimmed hook
  output in `CommitFailedError` messages, and add coverage for the whitespace-only stderr fallback
  case.

- [#31](https://github.com/sQVe/tau/pull/31)
  [`0e73867`](https://github.com/sQVe/tau/commit/0e7386752f3290316a9f2b83e4d7607f5e5f7edf) Thanks
  [@sQVe](https://github.com/sQVe)! - Cut the test suite's wall-clock time by supplying the TDD
  observation tests with runner reports instead of spawning a real Vitest process for every step,
  and by dropping a case that waited out the full runner timeout.

- [#243](https://github.com/sQVe/tau/pull/243)
  [`6778868`](https://github.com/sQVe/tau/commit/67788683047a76cb09535574cdbcc4fd138ccbbb) Thanks
  [@sQVe](https://github.com/sQVe)! - Ship skills and instruction sets from `src/`, and load Tau
  from `src/tau.ts`. A follow-up to a worker started before this update fails with "Saved worker
  skill is missing" when its profile names a bundled skill. Start a new worker instead.

- [#217](https://github.com/sQVe/tau/pull/217)
  [`043b4b4`](https://github.com/sQVe/tau/commit/043b4b4ada7f13d44da8342a87e52f2883587369) Thanks
  [@sQVe](https://github.com/sQVe)! - The workflow instructions tell a manager to start a new
  session when a batch of work has finished and no workers are running, and to carry state through
  handoff files and Linear.

- [#71](https://github.com/sQVe/tau/pull/71)
  [`8b2f55c`](https://github.com/sQVe/tau/commit/8b2f55c431788bb9866d230e9f31e3d6d47362fa) Thanks
  [@sQVe](https://github.com/sQVe)! - Restore cancellation of generic workers before their optional
  native session reference appears. Cancellation still checks the worker's process, shell, and
  terminal identity before sending input.

- [#134](https://github.com/sQVe/tau/pull/134)
  [`d773fca`](https://github.com/sQVe/tau/commit/d773fca7f278942b3f493c3c1f13ead595575915) Thanks
  [@sQVe](https://github.com/sQVe)! - Start Pi in the target workspace's manager pane when a handoff
  finds no agent there, instead of asking the user. The handoff skill still asks when several agents
  match, or when the workspace's first tab has several panes or none.

- [#169](https://github.com/sQVe/tau/pull/169)
  [`a51923f`](https://github.com/sQVe/tau/commit/a51923f128086f47c80a14fc170a861e03e0e42d) Thanks
  [@sQVe](https://github.com/sQVe)! - Show a Pi pane as blocked in Herdr while Pi waits on a prompt,
  such as `ask_user_question` or a confirmation. Herdr's Pi integration labels the pane with the
  prompt title.

- [#74](https://github.com/sQVe/tau/pull/74)
  [`3ee3d7a`](https://github.com/sQVe/tau/commit/3ee3d7a70d82ff56ff92ca0ca851c3c3db91ceed) Thanks
  [@sQVe](https://github.com/sQVe)! - Refuse Pi worker launch and follow-up before any herdr pane
  command when the parent's loaded extensions omit herdr's Pi integration. The error names the cause
  and `herdr integration install pi`. When herdr reports a started Pi worker without an
  `agent_session`, the failure detail names herdr's Pi integration instead of a generic identity
  error. Generic workers do not need the integration.

- [#242](https://github.com/sQVe/tau/pull/242)
  [`4043bea`](https://github.com/sQVe/tau/commit/4043bea9166fd6b9dd01c87ff824d559ca5a8605) Thanks
  [@sQVe](https://github.com/sQVe)! - The workflow instructions tell agents that IDs like `wMJ` and
  `wMJ:p1` name herdr workspaces and panes. Agents resolve the workspace with `herdr workspace get`
  before they search files, branches, worktrees, or Linear.

- [#252](https://github.com/sQVe/tau/pull/252)
  [`d4adf26`](https://github.com/sQVe/tau/commit/d4adf26f9bced3dfe65b756ff9836da03f02a4e7) Thanks
  [@sQVe](https://github.com/sQVe)! - Make `#interview` keep asking questions until it understands
  what you want, then summarize and wait.

- [#87](https://github.com/sQVe/tau/pull/87)
  [`6fa1b72`](https://github.com/sQVe/tau/commit/6fa1b721e7ea0bb090322d0a8665e1c85552516c) Thanks
  [@sQVe](https://github.com/sQVe)! - Keep the original error when cleanup or reporting also fails.
  Commit reports the group error with the cleanup error, reply results name why delivery is
  uncertain, and an unreadable parent or saved task is reported as unreadable instead of cancelled
  or unnamed.

- [#166](https://github.com/sQVe/tau/pull/166)
  [`c502629`](https://github.com/sQVe/tau/commit/c502629e8baea8ce56f9e752cb651d907b9c326c) Thanks
  [@sQVe](https://github.com/sQVe)! - Keep a worker's name in its tab label until its stop is
  confirmed. A worker whose cleanup ends unconfirmed may still run, so its name stays. Its terminal
  is still released for placement.

- [#81](https://github.com/sQVe/tau/pull/81)
  [`6b29208`](https://github.com/sQVe/tau/commit/6b29208c8570b062155c0f2ea20c53f7ce6bf09c) Thanks
  [@sQVe](https://github.com/sQVe)! - Include the parent session shutdown reason in worker cleanup
  records. Keep reload cleanup inside the original cancellation budget.

- [#58](https://github.com/sQVe/tau/pull/58)
  [`ced5e46`](https://github.com/sQVe/tau/commit/ced5e46938781f085ac0efcbf0ff34823a6cac44) Thanks
  [@sQVe](https://github.com/sQVe)! - Track JS/TS changes under apps, packages, functions, and infra
  as well as src when checking test freshness and suggesting edit hints. Include nested package,
  Vite/Vitest, TypeScript, lockfile, and pnpm/Vitest workspace configuration. Exclude dependency and
  common generated directories from both checks. Runner outcomes remain separate from freshness.

- [#99](https://github.com/sQVe/tau/pull/99)
  [`2bab28b`](https://github.com/sQVe/tau/commit/2bab28b942315b1518701804fea2116893c9c696) Thanks
  [@sQVe](https://github.com/sQVe)! - Sanitize task-derived widget labels, paste the chosen worker
  name after the history view closes, and keep cosmetic pane-title updates from delaying task
  dispatch.

- [#178](https://github.com/sQVe/tau/pull/178)
  [`bb85f2e`](https://github.com/sQVe/tau/commit/bb85f2e51004005bc396f7cc60b7fb2a56ef5242) Thanks
  [@sQVe](https://github.com/sQVe)! - Workers get their profile and handoff rules in the system
  prompt instead of the first message, so follow-ups do not resend them and compaction keeps them.
  The first message holds only the task and its deadline. Worker prompts drop lines that tool
  descriptions already state, and the `qa` profile now keeps its report under about 4,000 characters
  like `scout` and `reviewer`.

- [#224](https://github.com/sQVe/tau/pull/224)
  [`2a9302d`](https://github.com/sQVe/tau/commit/2a9302d441b862e27cae70bbe9ecd5a6a4503284) Thanks
  [@sQVe](https://github.com/sQVe)! - Tell the manager to act on a worker report without waiting for
  the user. It sends in-scope reviewer findings on a delegated change back to the worker, unless a
  skill it follows requires approval first. After any report, it starts the next step it owns. It
  asks only when that step needs a decision it cannot make, and it reports and stops when the work
  is done.

- [#163](https://github.com/sQVe/tau/pull/163)
  [`5e2f10c`](https://github.com/sQVe/tau/commit/5e2f10c198a9bc74ae78b24db059137e3832b865) Thanks
  [@sQVe](https://github.com/sQVe)! - Tell managers to make small edits themselves, including the
  small fix in a task they otherwise delegate.

- [#157](https://github.com/sQVe/tau/pull/157)
  [`d35f076`](https://github.com/sQVe/tau/commit/d35f076872f68cc8e55814cad25195f3a9c56d56) Thanks
  [@sQVe](https://github.com/sQVe)! - Title worker panes with the name and model only, such as
  `scout-as (claude-opus-5-5)`. A worker without a known model shows just its name.

- [#38](https://github.com/sQVe/tau/pull/38)
  [`9096f38`](https://github.com/sQVe/tau/commit/9096f381636ec137d739333c392762f7b5c80138) Thanks
  [@sQVe](https://github.com/sQVe)! - Limit bulk-read guidance to summaries, test inventories, and
  locating evidence in supplied files. Add guidance for checking consequential claims before edits
  or reports. This includes caller searches for integration claims and the actual diff and project
  rules for branch judgments.

- [#146](https://github.com/sQVe/tau/pull/146)
  [`9dc680b`](https://github.com/sQVe/tau/commit/9dc680b8770d0e3e64550da9179aa88d50f6b227) Thanks
  [@sQVe](https://github.com/sQVe)! - Keep follow-ups working when another Tau version saves worker
  records this one cannot read. Saved worker names accept any profile prefix. An unreadable record
  blocks a follow-up only when its predecessor is unreadable or names the same source task.

- [#165](https://github.com/sQVe/tau/pull/165)
  [`512df2d`](https://github.com/sQVe/tau/commit/512df2db3b6a3001b806a39ec716f6bdeaf6300c) Thanks
  [@sQVe](https://github.com/sQVe)! - Default the coding instructions to no comment. Ban comments
  that cite ADRs, tickets, PRs, or reviews, restate the signature below them, or state unchecked
  causes and measurements. Remove the ADR citations from code comments.

- [#73](https://github.com/sQVe/tau/pull/73)
  [`d644b9e`](https://github.com/sQVe/tau/commit/d644b9e2efc73417b4cefdb0d4cddb36d8241c0e) Thanks
  [@sQVe](https://github.com/sQVe)! - Number the source lines sent to commit comment review, so
  findings cite the line the reviewer sees. Line bounds still use the original source line count.

- [#77](https://github.com/sQVe/tau/pull/77)
  [`76a04c0`](https://github.com/sQVe/tau/commit/76a04c061c86a41e54844cc078eddd03e593eb83) Thanks
  [@sQVe](https://github.com/sQVe)! - Notify the parent once per unresolved generic
  observation-error episode instead of on every changed diagnostic. The latest error stays visible
  in status, and a successful inspection lets the next genuine failure notify again.

- [#91](https://github.com/sQVe/tau/pull/91)
  [`377c0bf`](https://github.com/sQVe/tau/commit/377c0bf7c27ceb643ee19aa86a69e67e85c5607a) Thanks
  [@sQVe](https://github.com/sQVe)! - Run one footer git status at a time. A burst of tool results
  now starts at most one more run.

- [#142](https://github.com/sQVe/tau/pull/142)
  [`e31e931`](https://github.com/sQVe/tau/commit/e31e93126e426d48de3eb977769c10f47a4ef0d7) Thanks
  [@sQVe](https://github.com/sQVe)! - Show the full model ID after the provider in worker pane
  titles, such as `meta-llama` instead of `llama` for `openrouter/meta/llama`. Task IDs and model
  references otherwise accept exactly what they did before.

- [#9](https://github.com/sQVe/tau/pull/9)
  [`1a8a14a`](https://github.com/sQVe/tau/commit/1a8a14a0a98bfa98117a8a193923903dda51e351) Thanks
  [@sQVe](https://github.com/sQVe)! - Add integration coverage for the commit flow against a real Pi
  `AgentSession`, driven by the faux provider from `@earendil-works/pi-ai`, and record the testing
  strategy in ADR 0005.

- [#151](https://github.com/sQVe/tau/pull/151)
  [`42b4560`](https://github.com/sQVe/tau/commit/42b4560eb6c1ff3664303695af5b994769926b74) Thanks
  [@sQVe](https://github.com/sQVe)! - Say in the `subagent_reply` description that a Pi reply needs
  the `questionId` from the worker's question notice, and that a Pi worker without a pending
  question takes no reply, so the parent should use `subagent_follow_up` after the worker stops.

- [#81](https://github.com/sQVe/tau/pull/81)
  [`6b29208`](https://github.com/sQVe/tau/commit/6b29208c8570b062155c0f2ea20c53f7ce6bf09c) Thanks
  [@sQVe](https://github.com/sQVe)! - Confirm cleanup after rejected Pi starts and stop
  identity-checked Pi workers when the start response fails or is cancelled.

- [#245](https://github.com/sQVe/tau/pull/245)
  [`86b6708`](https://github.com/sQVe/tau/commit/86b6708d76447e82d9401c9c4429a610f6b59183) Thanks
  [@sQVe](https://github.com/sQVe)! - Check that a plan is ready before an implementation handoff or
  a worktree for one. The handoff skill defines ready: the goal, the scope and what it excludes, the
  acceptance criteria, and every choice that changes the result are in the ticket or approved by the
  user, and its blockers are merged. When something is open, the sender asks its user and sends
  nothing, unless the user asks for a planning-only handoff that lists the open questions. Each
  implementation handoff carries a plan status of "agreed, nothing open", and the receiver asks its
  user before editing if the ticket conflicts with the message. The worktree skill creates a
  worktree only when the user asks for one.

- [#181](https://github.com/sQVe/tau/pull/181)
  [`4eec209`](https://github.com/sQVe/tau/commit/4eec2091a910111b418bec9dd208603b1f441085) Thanks
  [@sQVe](https://github.com/sQVe)! - Make the pr skill ask every question with `ask_user_question`,
  move an update's body to the template when it does not follow it, keep scratch files out of
  `/tmp`, save real check output after the task's changes are committed, and ignore GitHub's dropped
  trailing newlines when it verifies the body. Areas a reviewer read shallowly no longer force a
  draft, and when the review is the only gap the skill asks once, before the preview, whether to
  accept approved fixes, review again, or open as draft. Code review reports shallow reads as notes
  apart from gaps. The body leaves reviewer notes to the summary, and bot suggestions include bots
  the repository configures.

- [#253](https://github.com/sQVe/tau/pull/253)
  [`b32b9e9`](https://github.com/sQVe/tau/commit/b32b9e931dcb58d34efd2976cea53f2b30e06431) Thanks
  [@sQVe](https://github.com/sQVe)! - The `pr` skill puts the review result, checks, untested areas,
  and known gaps in the template's verification section instead of the summary. The fallback
  template adds "Untested" and "Open finding" lines. The `ask_user_question` tool now tells every
  agent to state the blocked decision and stop when the user closes the dialog without an answer.

- [#79](https://github.com/sQVe/tau/pull/79)
  [`29e019a`](https://github.com/sQVe/tau/commit/29e019a03e40062fd13444ca7d3c2ac0f8bd2909) Thanks
  [@sQVe](https://github.com/sQVe)! - Explain that foreground workers split the parent pane or one
  of its worker panes and preserve focus, manual split ratios, and unrelated panes. Parents choose
  foreground for work the user benefits from watching and background for the rest.

- [#129](https://github.com/sQVe/tau/pull/129)
  [`93a8877`](https://github.com/sQVe/tau/commit/93a8877e593336f1368ecd7b4418e38e0a11fd8d) Thanks
  [@sQVe](https://github.com/sQVe)! - The first foreground worker opens beside the parent on
  laptop-sized terminals, such as 193 columns by 60 rows, instead of stacking below it. Later
  workers are placed as before.

- [#140](https://github.com/sQVe/tau/pull/140)
  [`9cd7559`](https://github.com/sQVe/tau/commit/9cd75599ef8165c1361e2c3ef5e3ccbe8e454aaf) Thanks
  [@sQVe](https://github.com/sQVe)! - Name subagent panes after their profile when it is named
  `worker`, `scout`, or `reviewer`, so reviewers show as `reviewer-*` instead of `scout-*`. This
  includes user or project profiles that override one of those names. Other custom profiles keep the
  role prefix. Saved `scout-*` and `investigator-*` workers stay readable.

- [#39](https://github.com/sQVe/tau/pull/39)
  [`fb860de`](https://github.com/sQVe/tau/commit/fb860dec9df2dda7ad7fa4fb0c1a3d74558101fa) Thanks
  [@sQVe](https://github.com/sQVe)! - Remove commit recovery snapshots and their Git ref after
  verified restoration, keeping only the displaced inodes. Treat checker output matched by the
  external exclude rules that were in force at backup time as ignored, so `.git/info/exclude` and
  `core.excludesFile` artifacts no longer strand working edits.

- [#156](https://github.com/sQVe/tau/pull/156)
  [`8a8c305`](https://github.com/sQVe/tau/commit/8a8c305c621ff78f8f976dd8cb5d89a757635f98) Thanks
  [@sQVe](https://github.com/sQVe)! - Separate reading a worker's records from deciding its state.
  Worker state is unchanged; a test now keeps registered decision modules free of record reads, the
  clock, randomness, and the environment.

- [#148](https://github.com/sQVe/tau/pull/148)
  [`5d3183c`](https://github.com/sQVe/tau/commit/5d3183c32dcca4acf634011406edda6c63dae1f4) Thanks
  [@sQVe](https://github.com/sQVe)! - Add a bundled `qa` subagent profile. It uses a finished change
  in the app the user already runs from the worktree, as a user would in a browser or on the command
  line, and reports what a user would hit: departures from the task or linked spec, regressions,
  errors, and broken or confusing flows, each with repro steps and evidence. It does not edit the
  worktree or install, build, start, or stop anything; when the app is not running from the worktree
  or needs a test account, it asks the manager to check with the user. The manager passes only
  test-account credentials, because worker records keep them. The manager sends changes with
  user-visible behavior to `qa` alongside the reviewer. Browser testing needs the
  `pi-agent-browser-native` package.

  Split the bundled `scout` and `reviewer` instructions into short paragraphs, with a list for the
  reviewer's rerun conditions, without changing their wording.

- [#126](https://github.com/sQVe/tau/pull/126)
  [`e0e6f84`](https://github.com/sQVe/tau/commit/e0e6f84e6c6bf080b701fbe7d7e74375452c32d4) Thanks
  [@sQVe](https://github.com/sQVe)! - Make repository checks pass inside worker panes by isolating
  the test worker environment. Keep controller history tests out of the developer's Pi session
  directory. Allow worker tasks to authorize commits, merges, or resets while still forbidding extra
  model trials.

- [#128](https://github.com/sQVe/tau/pull/128)
  [`3f75087`](https://github.com/sQVe/tau/commit/3f75087ce20d8f693df85795d29357e787395330) Thanks
  [@sQVe](https://github.com/sQVe)! - Fail worker launches promptly after startup exits instead of
  waiting for herdr's timeout. Preserve the worker's failure detail and confirm the shell is bare
  before cleanup.

- [#85](https://github.com/sQVe/tau/pull/85)
  [`78f42c4`](https://github.com/sQVe/tau/commit/78f42c49cd2df789b0c0d182be869538fe97f13a) Thanks
  [@sQVe](https://github.com/sQVe)! - Pi workers must name a blocker to report incomplete. While at
  least a fifth of the task window and five minutes remain, the first incomplete report is refused
  and the worker is told to finish the assigned work. The blocker leads the saved summary.

- [#139](https://github.com/sQVe/tau/pull/139)
  [`073d06f`](https://github.com/sQVe/tau/commit/073d06f96546b06e4c8c9e6eb72643fb3584d83c) Thanks
  [@sQVe](https://github.com/sQVe)! - Refuse a Pi worker report whose summary misses the Changes,
  Evidence, Decisions, or Concerns heading, and name the missing sections so the worker can resend.
  The handoff template now asks for compact bullets and references, with None under empty sections.

- [#44](https://github.com/sQVe/tau/pull/44)
  [`587ef49`](https://github.com/sQVe/tau/commit/587ef494e2afda0f5af4b3e76eb8724cec558ae8) Thanks
  [@sQVe](https://github.com/sQVe)! - Show the remaining line range in clamped read hints. Suggest
  `bulk_read` only when more than 400 lines remain; otherwise, give a bounded read with `offset` and
  `limit`.

- [#235](https://github.com/sQVe/tau/pull/235)
  [`f1d78e7`](https://github.com/sQVe/tau/commit/f1d78e7b2a86922889a9ffa7b9f4e58cce3acf86) Thanks
  [@sQVe](https://github.com/sQVe)! - Report background worker failures instead of dropping them. A
  failed stop, such as a failed timeout notice, now appears in the worker's status. A failure to
  reattach saved workers at session start now shows an error in the UI.

- [#137](https://github.com/sQVe/tau/pull/137)
  [`9e3ff2e`](https://github.com/sQVe/tau/commit/9e3ff2e76171cfce4c70d362f4ddaae34f3e3090) Thanks
  [@sQVe](https://github.com/sQVe)! - Report every missing or non-file path in one `bulk_read`
  refusal instead of stopping at the first. Add coding instructions to run commands CC Safety Net
  may block in their own bash call and to append `|| true` only to probes.

- [#207](https://github.com/sQVe/tau/pull/207)
  [`36f9c80`](https://github.com/sQVe/tau/commit/36f9c80a7c365d5c24cea54a92fe31bf4b8ef52c) Thanks
  [@sQVe](https://github.com/sQVe)! - Send a worker's report reminder at Pi's final settle boundary
  instead of at the end of each run, so the reminder does not arrive during a retry or compaction
  and is not sent twice.

- [#81](https://github.com/sQVe/tau/pull/81)
  [`6b29208`](https://github.com/sQVe/tau/commit/6b29208c8570b062155c0f2ea20c53f7ce6bf09c) Thanks
  [@sQVe](https://github.com/sQVe)! - Ask Pi workers once for a missing report before settlement,
  within the original work deadline. Do not prompt reported, cancelled, waiting, or expired workers.

- [#65](https://github.com/sQVe/tau/pull/65)
  [`40efcee`](https://github.com/sQVe/tau/commit/40efceeca3cbd8fc03f0c0fbde17ee801769c79b) Thanks
  [@sQVe](https://github.com/sQVe)! - Restore Pi's cached model catalog when checking worker
  launches, saved replays, and worker startup. This avoids false model mismatches without enabling
  catalog network requests or relaxing model, provider, or safety checks. Preserve the cancellation
  error when catalog restoration is interrupted.

- [#144](https://github.com/sQVe/tau/pull/144)
  [`dcac7c1`](https://github.com/sQVe/tau/commit/dcac7c1ac4ccd0f612c2a5ad97f0758e4662f051) Thanks
  [@sQVe](https://github.com/sQVe)! - Cancelling a worker while the parent is reattaching to it no
  longer starts a second cleanup. The worker stays owned until its one cleanup finishes.

- [#81](https://github.com/sQVe/tau/pull/81)
  [`6b29208`](https://github.com/sQVe/tau/commit/6b29208c8570b062155c0f2ea20c53f7ce6bf09c) Thanks
  [@sQVe](https://github.com/sQVe)! - Keep worker capacity and follow-up claims reserved when final
  absence verification or pane closure fails. Preserve confirmed cleanup if only placement updates
  fail after the pane has closed.

- [#81](https://github.com/sQVe/tau/pull/81)
  [`6b29208`](https://github.com/sQVe/tau/commit/6b29208c8570b062155c0f2ea20c53f7ce6bf09c) Thanks
  [@sQVe](https://github.com/sQVe)! - Close unchanged worker panes after rejected starts. Allow
  follow-up retries after confirmed cleanup before assignment dispatch or acceptance. Wait for Pi's
  session identity before dispatching work.

- [#167](https://github.com/sQVe/tau/pull/167)
  [`5b572cb`](https://github.com/sQVe/tau/commit/5b572cb5d7a89f19bce48891fc31917ef834d55b) Thanks
  [@sQVe](https://github.com/sQVe)! - Tell managers to pass reviewers the worker's check log path
  and a diff hash, and to use one reviewer unless a large or risky change needs two. Shared briefs
  go in a file, cheap models get a shorter timeout, and multi-model discussions default to one round
  with two models. Reviewer and scout reports stay under about 4,000 characters and save longer
  details to a file.

- [#136](https://github.com/sQVe/tau/pull/136)
  [`ba26548`](https://github.com/sQVe/tau/commit/ba265482a4bcc1a999f52d7a135753b532bd4d38) Thanks
  [@sQVe](https://github.com/sQVe)! - Let `run_tests` accept existing test files whose paths contain
  brackets, such as Next.js routes like `app/[teamId]/page.test.tsx`. Globs are still refused. The
  tool description now says up front that it runs Vitest only.

- [#66](https://github.com/sQVe/tau/pull/66)
  [`fac14fb`](https://github.com/sQVe/tau/commit/fac14fbf221f7b6e23e08355f40c92e1d91f7aeb) Thanks
  [@sQVe](https://github.com/sQVe)! - Add three snippets for the end of a session. Score confidence
  rates each part of the session's work and names what would settle each doubt. Blind spots asks for
  the biggest thing you are missing. Simplify looks for a change that cuts complexity without losing
  capability.

- [#81](https://github.com/sQVe/tau/pull/81)
  [`6b29208`](https://github.com/sQVe/tau/commit/6b29208c8570b062155c0f2ea20c53f7ce6bf09c) Thanks
  [@sQVe](https://github.com/sQVe)! - Wait for an in-flight Pi start response within the cleanup
  budget before checking for worker absence. Prevent shutdown from freeing a slot while a late start
  leaves Pi running.

- [#118](https://github.com/sQVe/tau/pull/118)
  [`f9fb019`](https://github.com/sQVe/tau/commit/f9fb019715e807e9bebffda849a5c49279ae7e8c) Thanks
  [@sQVe](https://github.com/sQVe)! - Shorten subagent tool descriptions and clarify the inputs,
  worker states, and reply delivery results.

- [#212](https://github.com/sQVe/tau/pull/212)
  [`a0cb3bc`](https://github.com/sQVe/tau/commit/a0cb3bce8fe80b3d18080970ffc48679711a3797) Thanks
  [@sQVe](https://github.com/sQVe)! - Shorten the descriptions and guidelines of Tau's own tools,
  which every parent and worker sends on each turn. `run_tests` drops from 4,020 to 1,303
  characters, the six parent `subagent` tools from 5,561 to 3,792, the three worker tools from 2,067
  to 1,577, and the `commit` guidelines from 1,488 to 454. Run results, errors, and the `tdd` and
  `commit` skills still give the details that were cut.

- [#143](https://github.com/sQVe/tau/pull/143)
  [`3e4099d`](https://github.com/sQVe/tau/commit/3e4099db1c95e32f408f48c1e39dedb401b1a3d0) Thanks
  [@sQVe](https://github.com/sQVe)! - `subagent_status` no longer stops a worker whose saved
  evidence is unreadable, and launch and follow-up no longer stop a worker whose status is
  unreadable right after launch. Use `subagent_cancel` to stop it. Cancel now works even when the
  saved cleanup record is corrupt, for a worker this session still owns. Reading native output no
  longer refreshes worker identity or saves records.

- [#240](https://github.com/sQVe/tau/pull/240)
  [`3a5f075`](https://github.com/sQVe/tau/commit/3a5f075f8a1379e97ab8f7fe146c5106bdcf4ca5) Thanks
  [@sQVe](https://github.com/sQVe)! - Add a skill authoring guide and template in `docs/`, and a
  test that checks every skill's frontmatter, local links, headings, ADR mentions, and shell blocks.
  The `code-review`, `slice`, and `tdd` skills drop their last ADR mentions and the `Principles`
  heading.

- [#59](https://github.com/sQVe/tau/pull/59)
  [`eea0fbb`](https://github.com/sQVe/tau/commit/eea0fbb2cb5d72b7b608cbbbf2a6e1b5be6e86b6) Thanks
  [@sQVe](https://github.com/sQVe)! - Leave lockfiles such as `pnpm-lock.yaml` and `Cargo.lock` out
  of commit comment review, so large lockfiles no longer block commits. Commits that change only
  lockfiles skip review.

- [#59](https://github.com/sQVe/tau/pull/59)
  [`eea0fbb`](https://github.com/sQVe/tau/commit/eea0fbb2cb5d72b7b608cbbbf2a6e1b5be6e86b6) Thanks
  [@sQVe](https://github.com/sQVe)! - Guide the commit skill to split changes into small, isolated
  groups. Dependencies, prerequisite refactors, and documentation get their own commits.

- [#81](https://github.com/sQVe/tau/pull/81)
  [`6b29208`](https://github.com/sQVe/tau/commit/6b29208c8570b062155c0f2ea20c53f7ce6bf09c) Thanks
  [@sQVe](https://github.com/sQVe)! - Require two stable shell samples before worker startup. Retry
  a structured pane-busy rejection once after confirming absence, within the original deadline.

- [#34](https://github.com/sQVe/tau/pull/34)
  [`36bdff4`](https://github.com/sQVe/tau/commit/36bdff4a20b694ac3568efbd007c8bb8bed29bbd) Thanks
  [@sQVe](https://github.com/sQVe)! - Apply the staged candidate's Git checkout attributes during
  commit checks, including file encoding and line endings. Restore original working bytes and
  staging without conversion.

- [#34](https://github.com/sQVe/tau/pull/34)
  [`36bdff4`](https://github.com/sQVe/tau/commit/36bdff4a20b694ac3568efbd007c8bb8bed29bbd) Thanks
  [@sQVe](https://github.com/sQVe)! - Run staged commit checks in the existing checkout, keeping
  installed workspace dependencies available. Save verified recovery before hiding working edits and
  restore before review or approval. Retain recovery data and block further commits when checker
  writes or interrupted recovery need inspection.

- [#152](https://github.com/sQVe/tau/pull/152)
  [`fab8fc3`](https://github.com/sQVe/tau/commit/fab8fc371fb6f9419f1880fa97aef1a640f32abe) Thanks
  [@sQVe](https://github.com/sQVe)! - Commit an already-staged deletion in its group instead of
  failing at `git add`. A failed group no longer unstages changes that were staged before the call;
  it restores their earlier staging.

- [#127](https://github.com/sQVe/tau/pull/127)
  [`95a851a`](https://github.com/sQVe/tau/commit/95a851a04041eb40d7f5f454dea26616ff4635ef) Thanks
  [@sQVe](https://github.com/sQVe)! - subagent_status now returns the recovery details for
  unreadable worker evidence even when the call names an unknown question.

- [#117](https://github.com/sQVe/tau/pull/117)
  [`d7e4f22`](https://github.com/sQVe/tau/commit/d7e4f2248851d8bab68af469323d0be6e2da9241) Thanks
  [@sQVe](https://github.com/sQVe)! - Worker startup and cleanup no longer fail when a zsh prompt
  hook briefly occupies the shell. herdr now gets a start timeout below Tau's own budget and above
  herdr's 3000 ms minimum, so its structured timeout error reaches the task record. A launch with
  too little budget left is refused before `agent start`, and failures before any start say that no
  worker was started.

- [#124](https://github.com/sQVe/tau/pull/124)
  [`a28e14e`](https://github.com/sQVe/tau/commit/a28e14e0d167dc510fc5d9bd836900f45dbef5bc) Thanks
  [@sQVe](https://github.com/sQVe)! - Stop saved workers whose work budget expires before or during
  reattachment. Record the timeout and cleanup result instead of leaving a running worker without a
  deadline.

- [#81](https://github.com/sQVe/tau/pull/81)
  [`6b29208`](https://github.com/sQVe/tau/commit/6b29208c8570b062155c0f2ea20c53f7ce6bf09c) Thanks
  [@sQVe](https://github.com/sQVe)! - Stop owned workers within their cleanup budgets when the
  parent Pi session shuts down.

- [#40](https://github.com/sQVe/tau/pull/40)
  [`ba86a42`](https://github.com/sQVe/tau/commit/ba86a4227e5a475a42e9b416f5fe7822f20365b1) Thanks
  [@sQVe](https://github.com/sQVe)! - Make project and staged-file lint checks fail on warnings. Fix
  lint diagnostics and add scoped exceptions for test patterns, ordered operations, and
  ownership-sensitive control flow.

- [#52](https://github.com/sQVe/tau/pull/52)
  [`47e7c35`](https://github.com/sQVe/tau/commit/47e7c35a6dc7583a98c5bf25066f9b25e434a625) Thanks
  [@sQVe](https://github.com/sQVe)! - Keep successful Git hook content and message rewrites and
  added paths committed. Report the stored message, committed files, and changes from the reviewed
  tree. Preserve raw hook failures and commit success information when cleanup or reporting fails.

  Limit automatic comment-review returns to two per group. Remaining findings cause a refusal. New
  dispute evidence cannot reopen a refused tree; corrected trees remain reviewable. Stop remaining
  groups when an earlier hook committed their requested changes and no new staged changes remain.

- [#8](https://github.com/sQVe/tau/pull/8)
  [`959b778`](https://github.com/sQVe/tau/commit/959b778b7e45ecfe2c547d0d5032610cdfb526f5) Thanks
  [@sQVe](https://github.com/sQVe)! - Consolidate development tooling, preserve lint rules across
  the Vite+ upgrade, and verify Pi package loading in the test suite. Remove the unused
  workspace-state schema import while keeping its export.

  Update dependencies and enforce type-aware promise and unsafe-value checks.

- [#53](https://github.com/sQVe/tau/pull/53)
  [`10292ef`](https://github.com/sQVe/tau/commit/10292ef68ec8615aadb97f60004035350a0500c9) Thanks
  [@sQVe](https://github.com/sQVe)! - Clarify the unattended commit flow and retries after hook or
  comment review failures. Use the shared Git helper for staging and path queries so interrupted
  commands stop the commit flow. Preserve their lack of a timeout while keeping existing review
  calls bounded.

- [#34](https://github.com/sQVe/tau/pull/34)
  [`36bdff4`](https://github.com/sQVe/tau/commit/36bdff4a20b694ac3568efbd007c8bb8bed29bbd) Thanks
  [@sQVe](https://github.com/sQVe)! - Block commit work while recovery is pending, including
  incomplete recovery data. Add verified raw backup and conservative recovery support without
  changing preparation or candidate checks.

- [#162](https://github.com/sQVe/tau/pull/162)
  [`e9931e1`](https://github.com/sQVe/tau/commit/e9931e17a8bdbaa3d5141cff8a32250644d41672) Thanks
  [@sQVe](https://github.com/sQVe)! - Pi workers now give a `blockerKind` with an incomplete report.
  A `time` blocker is accepted only in the last tenth of the work window and is refused on every
  earlier attempt; other kinds keep the existing early-report rule. Workers now measure remaining
  time on their own clock, so a worker started after its parent no longer sees extra minutes.

- [#73](https://github.com/sQVe/tau/pull/73)
  [`d644b9e`](https://github.com/sQVe/tau/commit/d644b9e2efc73417b4cefdb0d4cddb36d8241c0e) Thanks
  [@sQVe](https://github.com/sQVe)! - Verify each inaccuracy finding from comment review against a
  numbered excerpt of the file before returning it. Findings the verifier does not establish become
  advisory `unverified` findings, so accurate comments no longer consume the two automatic returns.

- [#149](https://github.com/sQVe/tau/pull/149)
  [`b3b7c9e`](https://github.com/sQVe/tau/commit/b3b7c9ef570652413e4c9556bb5f099fb30df7ef) Thanks
  [@sQVe](https://github.com/sQVe)! - Save worker task records with a format version that no longer
  names the worker kind. Tasks saved in the previous format stay readable. A task saved by a newer
  Tau is skipped with a notice to restart the session, and it still blocks a second follow-up of the
  same source.

- [#50](https://github.com/sQVe/tau/pull/50)
  [`01c69b7`](https://github.com/sQVe/tau/commit/01c69b72f4c1d2e24d80fb37a6d6f22904fad6b7) Thanks
  [@sQVe](https://github.com/sQVe)! - Show focused test files and names, or full-suite scope, while
  `run_tests` runs. Include scope, duration, file-level failures, and input freshness in the result.

  Save bounded console output and the raw Vitest report, including successful runs, for inspection
  without rerunning tests. Console output beyond the capture limit no longer stops tests. Report
  truncation accurately and save each diagnostic independently.

  Record the command at the spawn point and save the selection and before/after input fingerprints.
  Show when execution did not start. Store diagnostics in the Pi agent's private `test-runs`
  directory. Cleanup keeps up to 32 completed runs for seven days and protects recent unfinished
  runs. These files are diagnostics, not reusable verification.

  Include test-support code under `tests/` in input fingerprints so helper-only changes invalidate
  freshness without making helpers selectable as tests.

- [#58](https://github.com/sQVe/tau/pull/58)
  [`ced5e46`](https://github.com/sQVe/tau/commit/ced5e46938781f085ac0efcbf0ff34823a6cac44) Thanks
  [@sQVe](https://github.com/sQVe)! - Show test hints before summaries so they remain visible in
  collapsed Pi results, including long failure output.

- [#58](https://github.com/sQVe/tau/pull/58)
  [`ced5e46`](https://github.com/sQVe/tau/commit/ced5e46938781f085ac0efcbf0ff34823a6cac44) Thanks
  [@sQVe](https://github.com/sQVe)! - Support exact nested test names in Vitest 5 using `>`
  surrounded by spaces. Keep space-separated names for Vitest 4. Show version-specific guidance and
  collected names when a focused filter matches nothing, without retrying or broadening selection.

- [#58](https://github.com/sQVe/tau/pull/58)
  [`ced5e46`](https://github.com/sQVe/tau/commit/ced5e46938781f085ac0efcbf0ff34823a6cac44) Thanks
  [@sQVe](https://github.com/sQVe)! - Distinguish unavailable Vitest package lookups from resolver,
  manifest, and binary failures. Keep safe error codes/types and available resolution paths in
  results and saved run records, even when execution never starts. Omit raw error text and manifest
  contents. Suggest inspecting the failure once or using the repository runner; Bash tests do not
  update Tau observations.

- [#111](https://github.com/sQVe/tau/pull/111)
  [`846cb44`](https://github.com/sQVe/tau/commit/846cb44af107487bfeb5a322c1a5b15419dd6da2) Thanks
  [@sQVe](https://github.com/sQVe)! - Stop the parent from sleeping while it waits for a worker. A
  worker notice arrives only after the current tool call finishes, so a long `sleep` held it back.
  The `subagent` tool now tells the parent to end its turn instead. While the session has an active
  worker, bash commands that sleep for 30 seconds or longer are rejected.

- [#81](https://github.com/sQVe/tau/pull/81)
  [`6b29208`](https://github.com/sQVe/tau/commit/6b29208c8570b062155c0f2ea20c53f7ce6bf09c) Thanks
  [@sQVe](https://github.com/sQVe)! - Wait for new worker panes to finish shell startup before
  launching Pi or native workers.

- [#221](https://github.com/sQVe/tau/pull/221)
  [`99dd64a`](https://github.com/sQVe/tau/commit/99dd64a9875b4798b5a4c1fdddc6f0edbb90081b) Thanks
  [@sQVe](https://github.com/sQVe)! - The Triage findings snippet asks what triggers a finding and
  what its fix costs, and allows a smaller fix that covers the concern.

- [#184](https://github.com/sQVe/tau/pull/184)
  [`3b80c2f`](https://github.com/sQVe/tau/commit/3b80c2f128e17a849b645a7b934ed20d1a5ebe18) Thanks
  [@sQVe](https://github.com/sQVe)! - Read worker task history once per widget refresh instead of
  once per row. A 112-row refresh drops from about 1.3 s to under 0.1 s.

- [#99](https://github.com/sQVe/tau/pull/99)
  [`2bab28b`](https://github.com/sQVe/tau/commit/2bab28b942315b1518701804fea2116893c9c696) Thanks
  [@sQVe](https://github.com/sQVe)! - Stop rescanning the reservation tree for each widget history
  row. Widget refreshes read current task records without a cache; the status tool keeps its
  descendant reservation checks.

- [#99](https://github.com/sQVe/tau/pull/99)
  [`2bab28b`](https://github.com/sQVe/tau/commit/2bab28b942315b1518701804fea2116893c9c696) Thanks
  [@sQVe](https://github.com/sQVe)! - Cancel pending streaming activity when newer worker activity
  is recorded. Keep settled activity intact and leave the last snapshot unchanged when Pi has
  disposed its context or usage is unavailable.

- [#208](https://github.com/sQVe/tau/pull/208)
  [`078048e`](https://github.com/sQVe/tau/commit/078048e2a6273688bd2c7b8876618c4ca1aa82e6) Thanks
  [@sQVe](https://github.com/sQVe)! - Cap a worker's successful `bash` output at 8,000 characters.
  The worker's model sees the head, the tail, and a marker with the cut size and the path of a
  private file that holds the full output. Failed commands keep their whole output. Parent sessions
  are unchanged.

- [#248](https://github.com/sQVe/tau/pull/248)
  [`ebadb3f`](https://github.com/sQVe/tau/commit/ebadb3facf68980b8a16daacdd3acf4edbfb8231) Thanks
  [@sQVe](https://github.com/sQVe)! - Tell `worker` subagents to ask the parent with
  `subagent_question` for checks that need a real browser, so the parent can start a `browser` or
  `qa` worker.

- [#202](https://github.com/sQVe/tau/pull/202)
  [`ec7fbfa`](https://github.com/sQVe/tau/commit/ec7fbfae53767f02f6c7cb1604b921ed740ff9bf) Thanks
  [@sQVe](https://github.com/sQVe)! - Accept a worker's time blocker in the last 90 seconds of any
  window, and warn the worker once when that point arrives. When a worker's final turn ends in an
  error or abort, skip the report reminder and show the error as `failure` in the parent's status
  and notice.

- [#99](https://github.com/sQVe/tau/pull/99)
  [`2bab28b`](https://github.com/sQVe/tau/commit/2bab28b942315b1518701804fea2116893c9c696) Thanks
  [@sQVe](https://github.com/sQVe)! - Keep the worker history deadline countdown for live states
  only. Stopped, unconfirmed, untracked, and unknown workers show the deadline as a clock fact
  instead of implying work is still counting down. List and detail navigation accept `home`, `end`,
  and encoded `shift+g` through the shared vim predicates.

- [#164](https://github.com/sQVe/tau/pull/164)
  [`a0764bb`](https://github.com/sQVe/tau/commit/a0764bbc407ee36082bdc9eab57467aafe8f658c) Thanks
  [@sQVe](https://github.com/sQVe)! - Label each worker tab with the names of the workers inside it,
  in launch order, instead of "Tau workers". Past three names, the label counts the rest. The label
  updates as workers join and stop. A failed tab rename never fails a launch or a stop.
