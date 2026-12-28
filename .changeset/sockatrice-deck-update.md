---
'@cockatrice/sockatrice': minor
---

Use `deckUpdate(deckId, deckList, isPublic?, colorIdentity?, onSettled?)` to replace a deck on the server, like “Save deck” in the desktop client.

`deckUpdate` sends `Command_DeckUpload` without `path`. To create a new deck, use `deckUpload`. It always sends `path`. Servatrice creates a new deck whenever that field is present, even if it is empty.

Pass `colorIdentity` on every update. Servatrice 3.1 overwrites the stored color identity each time. Omit `isPublic` to keep the current visibility.

`ISessionResponse` has two optional callbacks. On success, `updateServerDeck(deckId, treeItem)` receives the updated item. If the server omits it, `treeItem` is `undefined`. On failure, `updateServerDeckFailed(deckId, responseCode, failure?)` reports the error.
