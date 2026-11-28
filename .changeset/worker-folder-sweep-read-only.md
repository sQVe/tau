---
'tau': patch
---

Remove a worker scratch folder or package snapshot that holds read-only files or directories. When
the first removal is denied, the sweep makes the owned directories writable and retries the removal.
The repair does not change file modes. A folder that holds a mount point is refused, and a folder it
still cannot remove is reported once per Pi session with the folder path and a command that deletes
it by hand.
