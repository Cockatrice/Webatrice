---
'@cockatrice/webatrice': patch
---

- Viewing the top or bottom cards of a library now moves keyboard focus to that window. Focus returns when you close it, and Escape closes it from inside.
- Closing a revealed hand or library from inside its window returns focus to where you were when it opened.
- When several server notices or errors arrive together, focus moves into each one so screen readers have the new text to read. We haven't tested this with a screen reader yet.
- Closing a dialog you opened from a chat profile returns focus to that profile's button. Pressing Escape in a dialog no longer closes the chat profile behind it.
- Cancelling the removal of a share link returns focus to that link. The questions asked before removing a share link or a folder are now marked up for screen readers.
