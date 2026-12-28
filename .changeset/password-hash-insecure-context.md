---
'@cockatrice/sockatrice': patch
---

Use the local hashing library when `crypto.subtle.digest` is unavailable. A server that supports salted password hashing still receives a hash. Serve the app over HTTPS to protect the page itself in transit.
