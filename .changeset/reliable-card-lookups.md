---
'@cockatrice/webatrice': patch
---

When Scryfall can't be reached or is limiting requests, a deck import no longer calls the affected cards unknown. It lists them as not checked, says why and lets you retry just those cards or import anyway. An import also no longer drops the printing you chose because a lookup failed, and it says when that printing couldn't be checked. Importing from desktop Cockatrice does the same.

The printing picker now loads every printing of cards with more than 175, such as basic lands. If Scryfall fails partway, you can still use the printings that loaded. The picker says some may be missing and offers a retry. When you choose a playmat, a failed lookup no longer says the card doesn't exist.

If saving custom tokens, sets or download URLs fails, the message is now fully in your language, and it says so when the browser is out of storage space.
