---
'@cockatrice/datatrice': major
---

Correct the return types of Datatrice's server identity, login and registration selectors. In strict TypeScript, handle `null` for missing server details, connection descriptions, users and failure details. `getSupportsPasswordHash` returns `undefined` until the server reports its capability. Runtime values are unchanged.
