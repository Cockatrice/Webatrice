---
'@cockatrice/sockatrice': minor
---

Pass an optional fifth argument, `onSettled`, to `deckUpdate` to track an individual save. It receives `null` on success or `{ responseCode, failure? }` on error. The session callbacks still run.
