---
'@cockatrice/datatrice': major
---

Correct the TypeScript declaration for `WebClientContext`. Without a `WebClientProvider`, `useContext(WebClientContext)` returns `null`. The `useWebClient()` hook still throws in that case.
