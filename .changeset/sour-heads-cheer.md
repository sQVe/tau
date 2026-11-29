---
'tau': patch
---

The bash guard now reads a backgrounded shell's script from a heredoc it inherits, from a group
redirection such as `{ bash; } <<EOF &` or from an earlier `exec 0<<EOF`. It blocks those shapes
when the heredoc body hides a failure, and still allows them when the body is `true`.
