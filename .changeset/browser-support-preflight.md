---
'@cockatrice/webatrice': minor
---

Declare the supported browsers (Chrome/Edge 111, Firefox 114, Safari 16.4 or newer) and check, before the app loads, that the browser can run it. `browserslist` now lists those versions, and it drives autoprefixer, so the CSS carries fewer vendor prefixes. The Vite build target is pinned to the same versions.

A small classic script (`public/preflight.js`) runs before the app bundle. A browser that cannot parse modern JavaScript, has no ES module support, or lacks BigInt, WebSocket, secure random numbers, TextEncoder, structuredClone, fetch, IndexedDB or ResizeObserver gets an "Unsupported Browser" screen naming what is missing. The app bundle is not downloaded, where before the page stayed blank or the client failed later. The screen uses the app's theme colours and the user's language when a translation is available.

When Web Workers, BroadcastChannel or the clipboard are unavailable, the app starts with a warning that names the missing features.
