---
'@cockatrice/webatrice': patch
---

Removing a custom token no longer leaves Add token disabled if the unsaved changes prompt was open. If you choose another tab or token while Webatrice checks a name or saves a new token, it now respects that choice.

If Webatrice can't check or save a new token, it shows an error and keeps the name so you can try again.
