---
'tau': patch
---

Keep the detached-output guard blocking a shell that reads its script from a duplicated stdin
descriptor, such as `bash 0<&3`, and cover that case with a test.
