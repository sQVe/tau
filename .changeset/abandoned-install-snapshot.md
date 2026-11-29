---
'tau': patch
---

Report a worker package snapshot that an abandoned install keeps. When a launch stops while a
package install still runs, the cleanup reports the snapshot it kept, once per Pi session. The
report requests a worker scan, so the notice does not wait for the next launch or a worker event. If
the manager ends before the notice shows, the liveness sweep tries the removal again after its
24-hour unused window, and reports it if that removal also fails.
