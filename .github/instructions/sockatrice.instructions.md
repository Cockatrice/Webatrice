---
applyTo: "packages/sockatrice/**"
---

# Sockatrice instructions

Sockatrice is the **WebSocket transport layer** for [Cockatrice](https://github.com/Cockatrice/Cockatrice) — protobuf-over-WebSocket against a Servatrice host, command/response correlation, keep-alive, and reconnect policy. It ships independently as `@cockatrice/sockatrice` on GitHub Packages.

Sibling to [Webatrice](../../packages/webatrice/) (the React webclient, consumes the singleton via `useWebClient()`) and [Datatrice](../../packages/datatrice/) (the Redux store, consumes response callbacks via `attachResponseHandlers(store)`). Sockatrice owns no UI and no Redux.

## Position in the Cockatrice ecosystem

Cockatrice protocol is vendored, not re-implemented. `vendor/cockatrice` is a sparse-checkout submodule pinned to a Cockatrice release; `src/generated/**` is produced by `buf generate` from `libcockatrice_protocol/`. Never hand-edit generated output; never re-derive proto types from documentation. When desktop behavior overlaps with Sockatrice, read the desktop source as ground truth.

## Public API surface

| Subpath | Contents |
|---|---|
| `@cockatrice/sockatrice` | `WebClient`, `*Commands` namespaces, `*Events` namespaces, `PROTOCOL_VERSION`, `SOCKATRICE_FEATURES`, `setPendingOptions` / `consumePendingOptions`, `buildWebSocketUrl`, password-hash utilities |
| `@cockatrice/sockatrice/generated` | Raw proto types/schemas |
| `@cockatrice/sockatrice/types` | `WebsocketTypes` (status enum, connect-options families, signal-payload contexts, request/response contracts). Also flat, type-only exports such as `StatusEnum` and `CommandFailure`, which let other libraries name inferred types. Take their values from `WebsocketTypes` |
| `@cockatrice/sockatrice/testing` | Proto builders + mock-WebSocket helpers (side-effect-free) |
| `@cockatrice/sockatrice/testing/setup-hooks` | vitest `setupFiles` entry — installs global mock WebSocket, registers `beforeEach`/`afterEach` |

## Protocol version and feature flags

`PROTOCOL_VERSION` (currently `14`) is the protocol Sockatrice speaks; the `serverIdentification` event mismatches it and disconnects. `SOCKATRICE_FEATURES` declares the features Sockatrice's command/event handlers actually implement — consumers spread it into their `ClientConfig.clientfeatures` and append identity/policy declarations on top (Webatrice adds e.g. `2.7.0_min_version`).

`LoginConnectOptions.requirePasswordHash` prevents direct password submission on a connection that lacks both password hashing and challenge support. Set it for a legacy hash retry after probing a server that advertised hashing. When activation receives no credential, send only the activation command, report success and disconnect. A caller can then request a fresh sign-in without reusing a password from an earlier connection.

Servatrice's `Event_ServerIdentification.serverOptions` is a bitmask, not a struct: `passwordSaltSupported(serverOptions)` reads `SupportsPasswordHash` and is the only sanctioned way to check it. The separate `supportsChallengeResponse` field controls challenge login. An empty salt with no challenge means a guest login and must carry no password or saved hash. A 3.1 SQL server in legacy mode can omit the nonce for an unmigrated row. Refuse a missing or malformed challenge for a verifier. Keep the browser resource bounds in `passwordChallenge.ts` and bind all asynchronous credential preparation to the current connection via `prepareAuthentication`.

## Response routing for new commands

Results that feed a view route through `IWebClientResponse` (Datatrice stores them). Methods added for the Cockatrice 3.1 protocol are **optional** — `response.<scope>.method?.(…)` — so existing implementers keep compiling and adopt them as state lands; the `developer` scope is optional as a whole. One-shot dialog submissions (`report`, `reportAddComment`, `setCardArtParams`, `admin.resetUserPassword`) instead take `onSuccess` / `onFailure(responseCode)` callbacks like `replaySubmitCode`; a reset's temporary password is a secret and must never reach the store. Queries and other non-dialog commands report a failure through their scope's optional `commandFailed(command, responseCode, target, failure?)` (`target` names what the command acted on, `''` for a list; `failure` is the transport reason when the server never answered; the command names are the `SessionCommandName` / `AdminCommandName` / `ModeratorCommandName` / `DeveloperCommandName` unions); views react to Datatrice's `sessionCommandFailed` / `adminCommandFailed` / `moderatorCommandFailed` / `developerCommandFailed` signals rather than per-call callbacks, so a view can leave its loading state the way desktop shows "Failed to load reports.". A 3.0 server answers 3.1 commands with an error code, so consumers gate them on Datatrice's `server.Selectors.supports` (see datatrice.instructions.md#server-capabilities).

## Server message sanitization

Server-injected HTML (MOTD, server messages) flows through `sanitizeHtml` before display. Desktop renders raw via Qt `QTextBrowser`; the web client hardens via a DOMPurify allowlist restricted to `https?:` URIs (ftp is dead and would only widen attack surface from a hostile server). `ADD_URI_SAFE_ATTR: ['color']` is load-bearing — DOMPurify applies `ALLOWED_URI_REGEXP` to every attribute it isn't told is URI-safe, so `color="red"` would be stripped without it. Removing the entry breaks the `<font color="red">` sanitizer test.

## Public testing surface

Sockatrice exposes its test scaffolding as two distinct subpaths. `@cockatrice/sockatrice/testing` is the side-effect-free barrel — proto message builders, mock-WebSocket helpers, command-capture decoders, web-client stubs. `@cockatrice/sockatrice/testing/setup-hooks` is the vitest `setupFiles` entry: importing it installs a global mock `WebSocket`, registers `beforeEach` (fake timers + fresh `WebClient` singleton) and `afterEach` (`_resetAll()` + `vi.clearAllMocks()` + real timers). Only `globalThis.WebSocket` is mocked; everything downstream (`ProtobufService`, event registries, status transitions) runs as real code.

`clearAllMocks` is the only sanctioned per-test reset; `resetAllMocks` resets `vi.fn()` instances created inside `vi.mock(...)` factories at file load and breaks every spec.

## Module boundaries

- `src/generated/**` imports from nothing (leaf).
- Everything else may import generated code, but only via the relative path to `src/generated/index.ts`.
- Spec files are exempt.

## Build, test, release

| Command | Purpose |
|---|---|
| `npm install` | Triggers `prepare`: submodule sparse-checkout + `buf generate`. Required before anything else works. |
| `npm run lint` | ESLint with module boundaries. |
| `npm test` | Vitest unit tests (jsdom). |
| `npm run test:integration` | Integration suites against mocked WebSocket. |
| `npm run test:e2e` | Spins up Servatrice via `docker/servatrice/docker-compose.e2e.yml` using the root `.env.e2e` then `packages/sockatrice/.env.e2e`, runs e2e, tears down. |
| `npm run golden` | `lint` + `test` + `test:integration` — pre-commit/PR gate. |
| `npm run build` | `tsup` ESM bundle, then `.d.ts` files from TypeScript 7. |
| `npm run proto:generate` | Re-run `buf generate` after a vendor bump. |

The [release workflow](../workflows/release.yml) publishes Sockatrice to GitHub Packages. See the [package README](../../packages/sockatrice/README.md) for installation and the [Changesets guide](../../.changeset/README.md) for versioning.

## Conventions

- TypeScript, ESM only (`"type": "module"`, `sideEffects: false`).
- ESLint enforces 2-space indent, single quotes, semicolons, max line 140.
- proto3 unset fields surface as `0` / `""` — never assume `-1`. Detect absence via `isFieldSet` or string check before writing a sentinel.
