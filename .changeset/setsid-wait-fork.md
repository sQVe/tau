---
'tau': patch
---

Allow a `setsid -f` call that also waits for its child, such as `setsid -f -w cmd 2>/dev/null`.
setsid then returns the child's exit status, so the bash guard no longer blocks it as detached
output. A `setsid -f` call without a wait flag, or one run with `&`, is still blocked.
