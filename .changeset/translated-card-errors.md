---
'@cockatrice/webatrice': patch
---

When the printing picker can't load a card's printings, or an error stops a deck import from looking up its cards, the message is now in your language instead of in technical English. If Scryfall is limiting requests, the printing picker says so and asks you to wait a minute. The deck editor's card search and card details now also say when printings couldn't be loaded. Some failed Scryfall lookups still aren't reported: imported cards can be listed as unknown, and a card that your own card database lists without printings can still show none. When a token, spoiler or card version download is too large or can't be read, Webatrice now says that and that nothing was changed. A download that was too large used to be reported as a connection problem. The card update check no longer says you're up to date when the file it downloaded has no version.
