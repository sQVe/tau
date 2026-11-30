---
'tau': patch
---

The `slice` `read` path, and the `ticket` and `start_slice` tools, no longer report a body update
for a draft file whose text differs from the Linear description only by the newlines at its end.
Linear stores a description without them, so a plan now reports no write when the text matches.
