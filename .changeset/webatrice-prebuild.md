---
'@cockatrice/webatrice': patch
---

If two translation files use the same top-level key, the Webatrice build now fails even when the first value is empty. The build uses Node.js file operations in place of the `fs-extra` development dependency. Webatrice no longer lists `@dnd-kit/utilities` as a direct runtime dependency. It still comes with `@dnd-kit/core`.
