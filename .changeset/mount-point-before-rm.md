---
'tau': patch
---

Refuse to remove a worker temporary folder that is a mount point, or holds one, before deleting
anything. The gate reads `/proc/self/mountinfo`, so on a system without that file, such as macOS, it
sees no mounts and the folder is not protected.
