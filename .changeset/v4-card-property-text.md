---
'@cockatrice/webatrice': patch
---

Card previews and custom tokens now show text inside nested v4 XML tags and use the last value of a repeated property, as in desktop Cockatrice. Exporting a token keeps earlier entries and the markup in fields you leave unchanged.

For earlier imports, choose **Reload card database** to read the saved XML again. If Webatrice only has the old records, including custom tokens from TK.xml, import the original file again to recover missing text. Export any token edits first. Importing TK.xml replaces tokens with matching names.
