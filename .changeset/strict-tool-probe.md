---
'tau': patch
---

Clear the strict registration probe's `reached` flag inside `probeOutcome` before each readback, so
a reused probe reports only the wrapper it reached in that read. `stillInstalled` no longer resets
the flag itself.
