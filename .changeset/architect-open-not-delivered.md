---
'tau': patch
---

`architect` `open` on a running architect now returns
`{ status: 'running', terminal, delivered: false, next }` instead of
`{ status: 'running', terminal }`. `next` tells the lead to send the request with `handover` `send`
after `hc wait` shows the architect ended its turn. `open` still sends nothing itself.
