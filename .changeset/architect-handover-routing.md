---
'tau': patch
---

Fix two architect defects. The visible architect refuses a `handover send` to any terminal other
than its current lead, except a non-final send to the lead of a live ask this session took. A final
handover goes only to the current lead. A hidden `ask` waits until its terminal exits or its
deadline instead of reporting `needsOpen` when the terminal only paused.
