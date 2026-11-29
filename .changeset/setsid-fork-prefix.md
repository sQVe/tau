---
'tau': patch
---

Block a `setsid` fork spelled as a long-option prefix, such as `setsid --fo cmd 2>/dev/null`.
getopt_long reads any unique prefix of `--fork` as the fork option, so the bash guard now treats
those spellings as detached output too.
