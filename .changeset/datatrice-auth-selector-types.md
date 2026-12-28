---
'@cockatrice/datatrice': major
---

Correct the return types of `server.Selectors`. Strict TypeScript consumers must handle `null` for missing server, user, login, registration, staff, deck, replay and report data. `getSupportsPasswordHash` returns `undefined` until the server reports its capability. Runtime values are unchanged.
