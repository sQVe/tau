---
'tau': patch
---

The bash guard now reads a shell's script from the redirections that reach descriptor 0, including
those set by an `exec` or an enclosing group. `exec 0<script.sh; bash &` is blocked as an unreadable
script file, while `bash 1>/dev/null 0<&1 &` is allowed because its stdin duplicates the null
device.
