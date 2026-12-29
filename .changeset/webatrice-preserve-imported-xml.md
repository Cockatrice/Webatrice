---
'@cockatrice/webatrice': patch
---

Prevent crashes when imported card data contains nested XML where Webatrice expects plain text, including in the database version. Editing a custom token now preserves the imported fields you leave unchanged. When you export a custom token from an older file without an explicit token marker, Webatrice adds the marker to TK.xml.
