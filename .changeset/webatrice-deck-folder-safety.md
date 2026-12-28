---
'@cockatrice/webatrice': patch
---

Prevent deck changes from reaching the wrong folder when paths are too long or names are too similar.
Deck imports and first draft saves now work on local HTTP connections without `crypto.randomUUID`.
