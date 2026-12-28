---
'@cockatrice/sockatrice': major
'@cockatrice/datatrice': major
'@cockatrice/webatrice': minor
---

Sign in with typed or saved passwords on Servatrice 3.1, including strict servers, while retaining support for 3.0. Registration, password changes and resets create verifiers on servers that support them. Login failures now show the server's reason and any retry time.

Sockatrice and Datatrice require Node.js 20.19.0 or later. Implementations of `ISessionResponse.loginFailed` now receive an optional `LoginFailure` object instead of a numeric response code. Registration failures can also include a response code. Sockatrice now exports `buildWebSocketUrl(host, port)` for callers that need to compare server endpoints. Set the optional `LoginConnectOptions.requirePasswordHash` flag to reject direct password transmission if login capabilities differ from a previous probe. When activation succeeds without a supplied password or hash, Sockatrice disconnects and waits for an explicit sign-in.

Datatrice adds failure details to server state. Its login success action no longer contains a reusable password credential. Synchronous subscribers that save credentials must call `withLoginCredential(store, loginId, receive)` during dispatch.
