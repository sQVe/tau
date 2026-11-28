---
'tau': patch
---

Remove a worker scratch folder or package snapshot that holds read-only files or directories. When
the first removal is denied, the sweep makes the owned directories writable and removes the folder
again. It never follows a symlink or changes a file. A folder it still cannot remove is reported
once per Pi session with the folder path and a command that deletes it by hand.
