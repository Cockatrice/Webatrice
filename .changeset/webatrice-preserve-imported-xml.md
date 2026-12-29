---
'@cockatrice/webatrice': patch
---

Fix crashes caused by nested XML in imported card details and database versions. Editing a custom token now preserves the imported fields you leave unchanged. If the token changes elsewhere, Webatrice blocks saves and removals from an outdated copy. When you export custom tokens from older files, Webatrice adds any missing token markers to TK.xml.
