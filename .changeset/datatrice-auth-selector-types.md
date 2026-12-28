---
'@cockatrice/datatrice': major
---

Correct the return types of `server.Selectors`. Strict TypeScript consumers must handle `null` for missing server, user, login, registration, staff, deck, replay and report data. `getSupportsPasswordHash` returns `undefined` until the server reports its capability.

`getBanHistoryByUser`, `getWarnHistoryByUser` and `getAdminNotesByUser` return `undefined` until the store has a result for that user. Once loaded, a history can be an empty array and a note can be an empty string. Runtime values are unchanged.
