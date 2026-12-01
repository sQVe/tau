---
'tau': patch
---

The commit guard now reads the script a shell receives through a pipe. It follows `cat` file
operands and its stdin, `tee` pass-through, a `-` operand, and a producer's own stdin redirection
back through the pipeline, and it reads a shell inside a group that a pipe feeds.

Verdicts that tighten:

- The commit guard blocks `cat commit.sh | bash` when `commit.sh` commits. The same rule covers
  `cat < commit.sh | bash`, `cat commit.sh | cat | bash`, `cat commit.sh | tee log.txt | bash`,
  `env cat commit.sh | bash`, `{ cat safe.sh; cat commit.sh; } | bash`, and
  `cat commit.sh | { echo hi; bash; }`.
- The commit guard reads every part of one piped stdin as one script, so
  `cat half1.sh half2.sh | bash` blocks when the halves together form a commit command.
  `cat a.sh | cat - - | bash` reads `a.sh` once, because a consumed stream adds no more.
- The commit guard blocks `cat <<EOF | bash` when the heredoc body holds a variable command word,
  such as `$CMD`, because a heredoc on a pass-through producer is shell code, like `bash <<EOF`.
- The commit guard carries the newline bash writes after a here-string word, so
  `cat - commit.sh <<< '# comment' | bash` blocks when `commit.sh` commits.
- The commit guard parses the parts before and after a producer it cannot read as separate scripts,
  so `{ cat half1.sh; echo ment; cat half2.sh; } | bash` stays allowed even though the halves
  together would name a commit command.
- The commit guard fails closed on an expansion in a `cat` operand, as in `cat "$F" | bash`, and on
  a stdin target it cannot name.

Verdicts that stay allowed:

- The commit guard allows `cat safe.sh | bash` when `safe.sh` holds no commit, and `echo hi | bash`,
  `ls | bash`, `cat missing.sh | bash`, `cat commit.sh | wc -l | bash`,
  `cat commit.sh | bash safe.sh`, `cat commit.sh | bash < safe.sh`, and
  `cat commit.sh | { cat safe.sh | bash; }`.
- A variable used as data stays allowed, as in `printf '%s\n' 'echo "$HOME"' | sh`.
- A producer that is not `cat` or `tee`, such as `head`, `sed`, `wc`, or an unresolved program word,
  carries no code. `xargs cat` reads as `cat` and can over-block.
