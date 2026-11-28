---
'tau': patch
---

Make `PiLaunchResult` a union of completed, started-unverified, and failed launches, so a caller
cannot read a field the outcome does not carry. The launch behaviour does not change.
