---
'@cockatrice/webatrice': patch
---

Removing the Google Analytics measurement ID now stops Webatrice from loading the tag on the next reload, even with a warm cache. Custom hosts should switch from `env.js` to `env.json` and clear the unused file when upgrading or rolling back.
