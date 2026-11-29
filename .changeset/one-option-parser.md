---
'tau': patch
---

The bash guard and the commit guard now read a shell's option letters through one parser in
`src/shell/shellOptions.ts`, so both guards give the same answer for the same option word. The
parser covers `-s`, `+s`, `-c`, `+c`, `-oc`, `--stdin`, `--rcfile` and `--init-file`.

One verdict changes: `--stdin` now means standard input for `shellScriptOf`. Bash and sh reject the
word with `--stdin: invalid option` and exit 2, and zsh reads its code from standard input, so the
readers judge standard input instead of the file operand.
`shellScriptOf(['bash', '--stdin', 'x.sh'])` reports `none` instead of the file `x.sh`. The four
readers are the bash guard, the commit guard through `shellMode`, the inbox guard in
`src/extensions/inbox/guardDecision.ts`, and the started model readback in
`src/piStart/startedModel/startedModelReadback.ts`.

- The bash guard reads `bash --stdin script.sh` as a shell that reads the terminal, so it allows the
  command instead of blocking an uninspectable script file. A detached
  `bash --stdin script.sh >/dev/null 2>&1 &` reports a hidden failure instead of a script file.
- The started model readback reports a terminal whose foreground is `bash --stdin script.sh` as a
  non-Pi foreground instead of waiting for Pi until the caller's deadline.
- The commit guard and the inbox keep their current verdicts; their cases pin the shared answer.

`+c`, `-oc` and `+s` keep their current answers, which bash disagrees with. A later change moves
those rules in the same parser.
