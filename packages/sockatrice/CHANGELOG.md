# @cockatrice/sockatrice

## 5.1.0

### Minor Changes

- 5430eaf: Use `WebClient.protobuf.hasPendingZoneChange` to check whether a command could still change a card's position. This includes batched commands and actions taken as a judge.
- c80676f: TypeScript libraries can now re-export the `Actions` and `Selectors` of `server`, `rooms` and `games` with their inferred types, without error TS2883. Update both packages together for the complete fix. Existing types and runtime code are unchanged.

  New type exports:

  - `@cockatrice/sockatrice/types`: `AdminCommandName`, `CommandFailure`, `LocalLoginFailure`, `LoginSuccessContext`, `ModeratorCommandName`, `PendingActivationContext` and `StatusEnum`. `CommandFailure` and `StatusEnum` are types only here. Use `WebsocketTypes` for their values.
  - `@cockatrice/datatrice`: `EventTime`, `JoinedGames`, `JoinedRooms`, `PrivateMessage`, `RoomsStateMessages`, `RoomsStateRooms`, `RoomsStateSortGamesBy`, `RoomsStateSortUsersBy`, `ServerLatency` and `ServerStateSortUsersBy`.

### Patch Changes

- db7c705: Moved development, CI and releases to Node.js 26. The core libraries still support Node.js 20.19.0 and later.
- 5d3f675: Updated the `typescript-eslint` development dependency to 8.79.0 across all three packages.
- dc03ea4: Use DOMPurify’s own types when initializing the server message sanitizer. The HTML allowlist and link handling are unchanged.
- 2356e44: Built the published library types with TypeScript 7. The types themselves are unchanged and still work with TypeScript 6.
- 76bddef: Switched development typechecks, the library declaration script and the app’s translation checks to TypeScript 7.

## 5.0.0

### Major Changes

- 09f5f21: Sign in with typed or saved passwords on Servatrice 3.1, including strict servers, while retaining support for 3.0. Registration, password changes and resets create verifiers on servers that support them. Login failures now show the server's reason and any retry time.

  Sockatrice and Datatrice require Node.js 20.19.0 or later. `ISessionResponse.loginFailed` now receives an optional `LoginFailure` object. Existing handlers that take no arguments still work. Registration failures can also include a response code. Sockatrice now exports `buildWebSocketUrl(host, port)` for callers that need to compare server endpoints. Set the optional `LoginConnectOptions.requirePasswordHash` flag to reject direct password transmission if login capabilities differ from a previous probe. When activation succeeds without a supplied password or hash, Sockatrice disconnects and waits for an explicit sign-in.

  Datatrice adds failure details to server state. Its login success action no longer contains a reusable password credential. Synchronous subscribers that save credentials must call `withLoginCredential(store, loginId, receive)` during dispatch.

- 928ce0d: Use Sockatrice and Datatrice 5.x together with `@bufbuild/protobuf` 2.17.0 or later in the 2.x line. Both libraries now publish declarations that work with TypeScript's Bundler and NodeNext resolution modes.

  Datatrice still supports Redux Toolkit 2.11.2. Its React entry point requires React 18.2 or 19 and React Redux 9.1 or later in the 9.x line. The Sockatrice testing entry points require Vitest 5.1.2 or later in the 5.x line. These peers are optional for core use.

- 4938270: Update the protocol bindings and end-to-end test server to Cockatrice 3.1.2. The wire protocol stays at version 14, so Webatrice can still use Servatrice 3.0.

  Several types in `@cockatrice/sockatrice/generated` now require additional properties, including `ServerInfo_Room.channelList` and `Event_ServerIdentification.supportsChallengeResponse`. If you construct messages as object literals, use `create(schema, fields)` from `@bufbuild/protobuf` to supply defaults for omitted fields.

  Use `SERVATRICE_IMAGE=<image> npm run test:e2e` to test another release. Browser tests select features from the version the server advertises.

### Minor Changes

- 49ddf91: Every command now reaches a terminal outcome. A pending command that gets no response within its deadline (default 18 s, desktop's `(timeout + 1) * keepalive`; override per command with `CommandOptions.timeoutMs`), or that is in flight when the connection closes, starts reconnecting or is replaced by a new `connect()`, is answered with a synthesised `RespNotConnected`, as desktop's `RemoteClient` does. `onError` receives a third argument, `WebsocketTypes.CommandFailure` (`NotSent`, `Timeout`, `Disconnected`), so callers can tell a transport failure from a server rejection; `onResponse` and `onSuccess` never see a synthesised answer, and a late response for an expired command is dropped.

  Deck list/download/upload, join room and create game now report failures through new optional `IWebClientResponse` callbacks (`deckListFailed`, `deckDownloadFailed`, `deckUploadFailed`, `joinRoomFailed`, `createGameFailed`). The moderator and admin `commandFailed` callbacks gain a fourth `failure` argument carrying the same reason. A join-game transport failure settles the join dialog through `setJoinGameError`. Login, password-salt, register and activate no longer overwrite the connection status (a ban or shutdown reason) when a disconnect cuts them off, and report a no-response message on timeout. A password-salt request cut off by a drop no longer cancels the reconnect: `requestPasswordSalt`'s `onFailure` now receives the `CommandFailure`. `joinRoom(roomId, userInitiated = true)` passes its flag to `joinRoomFailed` as a fourth argument, and autojoin from `Event_ListRooms` sends `false`.

- 1110945: Echo optional client-only request identities for moderation queries, role changes, log searches and their user-info prerequisite. Carry identities on success and failure actions without adding them to stored domain data. Existing callers can omit correlation.
- 7a748cb: Expose optional client-only request identities on command failures and deck downloads. Carry join failure codes and transport reasons for consumer translation instead of protocol-owned English text.
- 65c122c: Add an optional trailing request ID to joinGame and echo it on success, rejection, transport failure, and pending callbacks. Existing callers keep their callback arity, and the identity stays off the wire. Suppress disconnected join outcomes after the session ends using the shared session-lifetime guard.
- 5f0edff: Moderator and admin commands now report failures. `IModeratorResponse` and `IAdminResponse` gain an optional `commandFailed(command, responseCode, target)` callback, fired when ban/warn history, the warn list, admin notes, the log search, replay-access grants, forced activation or `adjustMod` come back with a non-OK code. `forceActivateUser` now reports success on `RespActivationAccepted`, the code Servatrice actually answers with. `ISessionResponse` gains an optional `getUserInfoFailed(userName, responseCode)`, so a failed `getUserInfo` is reported instead of going silent.
- 7848220: Room and chat commands now report their failures the way desktop handles them, with #04's `CommandFailure` reason when the server never answered. Every new `IWebClientResponse` callback is optional, so existing implementations keep compiling.

  **Joining a room.** `joinRoom(roomId, userInitiated = true)` mirrors desktop `TabServer::joinRoom`: `joinRoomFailed` keeps #04's `userInitiated` flag (auto-joins from `Event_ListRooms` report `false`), a join for a room already being joined is folded into the pending one, and a `RespContextError` (the server still counts you as a member) is healed once by leaving and rejoining before it is reported.

  **Room chat.** `roomSay` reports a `RespChatFlood` rejection (desktop `TabRoom::sayFinished`), or a message the server never answered, through the new `IRoomResponse.roomSayFailed?(roomId, message, responseCode, failure?)` with the unsent text.

  **Private messages.** `message` reports `RespInIgnoreList`, `RespNameNotFound` and `RespChatFlood` rejections (desktop `TabMessage::messageSent`), or a message the server never answered, through the new `ISessionResponse.privateMessageFailed?(userName, message, responseCode, failure?)` with the unsent text.

  **A user's games.** `getGamesOfUser` reports the request through the new `ISessionResponse.getGamesOfUserPending?(userName)` and `getGamesOfUserFailed?(userName, responseCode, failure?)`, alongside the existing success callback.

  **After a disconnect.** Commands still in flight when the session ends (DISCONNECTED) are failed after the response layer has reset for that session, so `roomSayFailed`, `privateMessageFailed`, `joinRoomFailed` and `getGamesOfUserFailed` are not called for them; a failure while RECONNECTING is still reported.

- 13bbecb: Account commands now report outcomes and send requests in the format Servatrice expects.

  - `accountEdit(params, onEdited?, onFailure?)` takes a params object and leaves omitted fields unset,
    so an edit without `passwordCheck` no longer fails with `RespWrongPassword`. The positional
    `accountEdit(passwordCheck, realName?, email?, country?)` form is deprecated but still works. It now
    treats an empty `passwordCheck` as absent.
  - `accountPassword(oldPassword, newPassword, onChanged?, onFailure?)` sends a verifier for
    challenge-response servers, a salted hash for servers that support only the older hashing
    protocol, or the new password in plaintext otherwise. Its `Promise` rejects if credential
    preparation fails. The `accountPassword(oldPassword, newPassword, hashedNewPassword)`
    form still works, sends the non-empty credentials as given, returns `void`, and is deprecated.
  - `accountPassword` does not send desktop's `Command_RequestPasswordSalt` pre-check, so an account
    without a stored salt is reported by the password command itself rather than before it is sent.
  - `accountImage(image, onChanged?, onFailure?)`.
  - Each `onFailure(responseCode, failure?)` also receives the transport `CommandFailure` (timeout,
    lost connection, not sent) when the server never answered.
  - `ISessionResponse.accountActivationFailed` takes an optional `CommandFailure`, and the developer
    `viewLogHistory` reports failures through `moderator.commandFailed` like the moderator family.
  - `WebClient.serverSupportsPasswordHash` records the identification capability, and
    `ISessionResponse.updateInfo` receives it as a new optional third argument (absent = unknown).
    Existing two-argument `updateInfo` handlers still work.

- 9783ccb: Adds `isBuiltinZone(name)`, which tells the seven zones every Servatrice player has apart from the custom zones a forked server may add.
- 73cb74f: Add an optional client-only request ID to game deck selection and echo it on both success and failure callbacks, preserving callback arity for existing callers.
- 5c2f719: `deckSelect` now reads Servatrice's `Response_DeckDownload` and passes the server's copy of the deck to the new optional `IGameResponse.deckSelected(gameId, deckList)` callback. A rejected or unanswered deck select reaches the new optional `IGameResponse.deckSelectFailed(gameId, responseCode, failure?)`. Desktop builds its pre-game deck view and sideboard editor from that string, and clients now have it too.
- 30c3f77: Pass an optional fifth argument, `onSettled`, to `deckUpdate` to track an individual save. It receives `null` on success or `{ responseCode, failure? }` on error. The session callbacks still run.
- 96ba613: Use `deckUpdate(deckId, deckList, isPublic?, colorIdentity?, onSettled?)` to replace a deck on the server, like “Save deck” in the desktop client.

  `deckUpdate` sends `Command_DeckUpload` without `path`. To create a new deck, use `deckUpload`. It always sends `path`. Servatrice creates a new deck whenever that field is present, even if it is empty.

  Pass `colorIdentity` on every update. Servatrice 3.1 overwrites the stored color identity each time. Omit `isPublic` to keep the current visibility.

  `ISessionResponse` has two optional callbacks. On success, `updateServerDeck(deckId, treeItem)` receives the updated item. If the server omits it, `treeItem` is `undefined`. On failure, `updateServerDeckFailed(deckId, responseCode, failure?)` reports the error.

- 5ceebd0: Expose an optional deck-selection flag on game player-properties callbacks so consumers can distinguish repeated selections from playmat announcements.
- 3c97444: Command round-trip times (Cockatrice #7153). `ProtobufService` times every answered command from send to response in a 64-sample rolling window and reports the last, median, 95th-percentile and maximum round trip, plus the window itself, through the new optional `ISessionResponse.updateLatencyStats(stats, samplesMs)` at most once a second. The window is cleared, and zeroed stats reported, when the connection drops. New `WebsocketTypes.LatencyStats` type.
- d35691a: Adds `request.game.moveCardAndShuffle(gameId, move, shuffle)`, which sends a `Command_MoveCard` and a `Command_Shuffle` in one command container, the way desktop moves several cards to the top or bottom of a library and shuffles the moved block so their order stays hidden.
- 1cd1d60: Add an optional client-only request ID to nextTurn and echo it through optional success and failure response callbacks, preserving calls without correlation.
- 5ca764d: Use the Cockatrice 3.1.2 protocol bindings. `PROTOCOL_VERSION` stays at 14.

  - Moderator commands now cover card-art rules, `getUserSessions`, `getUserAlts`, `getModeratorLastLogins`, `removeUserAvatar` and the moderation queue (`reportList`, `reportAssign`, `reportResolve`, `reportUserInfo`, `reportStats`, `replayDownloadByGameId`).
  - Admin commands add `resetUserPassword` and a `shouldBeDeveloper` flag on `adjustMod`.
  - The new `request.developer` scope exposes `getServerStats` and `viewLogHistory` through `ProtobufService.sendDeveloperCommand`.
  - Session commands add `report`, `reportMyList`, `reportDetails`, `reportAddComment`, `setCardArtParams`, deck share links and public decks. `deckUpload` accepts `isPublic` and `colorIdentity`.
  - Game commands add `setPlaymat`. Sockatrice also registers `Event_GameLogNotice`.

  The new `IWebClientResponse.developer` scope and `commandFailed` callbacks are optional. Session, admin and moderator handlers accept `commandFailed(command, responseCode, target, failure?, requestId?)`. The developer handler omits `requestId`. Developer `viewLogHistory` failures go to `moderator.commandFailed`. The command names are typed by `SessionCommandName`, `AdminCommandName`, `ModeratorCommandName` and `DeveloperCommandName`.

  `report`, `reportAddComment` and `setCardArtParams` accept optional success callbacks (`onSubmitted`, `onAdded` and `onSuccess` respectively) and `onFailure(responseCode)`. `resetUserPassword` accepts `onReset(userName, temporaryPassword)` and `onFailure(responseCode, failure?)`. Only the caller receives the temporary password.

  Update `ISessionResponse.loginFailed` to accept an optional `WebsocketTypes.LoginFailure` object. Read `failure?.responseCode` for a server rejection, including `RespPasswordChangeRequired` and `RespServerFull`. A local failure may have no response code.

- 7a93351: `WebClient.replayGameEventContainer` now reports each recorded container's game time through the new optional `IGameResponse.replayGameTimeSynced(gameId, secondsElapsed)` before playing its events, when the container carries one. Servatrice stamps `seconds_elapsed` only on the containers it records, so this is how a client logs a replay's lines at the game time they were played, however fast the replay runs.
- a3f88c5: Add an optional client-only request ID to replayList and echo it on success and failure, preserving callback arity for existing callers.
- 097bad6: Replay playback and replay-command error reporting.

  `WebClient.replayGameEventContainer(container, gameId)` feeds one recorded `GameReplay` event container through the live game-event pipeline, addressed to a local game id (Servatrice stores replay containers with `game_id` cleared). Replays therefore rebuild state with the same handlers, reducers and log lines as a live game, and nothing is sent to the server. `WebClient.loadReplayGame(gameId, gameInfo)` and `unloadReplayGame(gameId)` create (or rewind) and remove that local game through the new optional `IGameResponse.replayGameLoaded` / `replayGameUnloaded` members, so a client never has to write the replay game into its store itself.

  `replayDownload` takes optional `onDownloaded(replayData)` and `onFailure(responseCode, failure?)` callbacks, and `replayDeleteMatch`, `replayModifyMatch` and `replayGetCode` take an optional `onFailure(responseCode, failure?)`, so a caller can tell watching from saving a download (with `onDownloaded` the bytes go only to the caller and `replayDownloaded` is not raised) and surface rejections such as `RespFunctionNotAllowed`. `failure` is the `CommandFailure` transport reason (set when the server never answered), and `replaySubmitCode`'s `onFailure` now receives it too. A failed `replayList` reports through the new optional `ISessionResponse.replayListFailed(responseCode, failure?)`. `Event_ReplayAdded` without match info (a moderator grant or a redeemed share code) now refreshes the replay list, as desktop does, instead of passing `undefined` to the store.

- c1faeb4: Accept optional per-container replay options in `WebClient.replayGameEventContainer` and forward them to the reveal response callback. Replay consumers can suppress reveal windows during seeking while live game events carry no replay options.
- dd6fcaa: Report views can now tell a failure from a slow server. The moderation-queue builders `reportList`, `reportAssign`, `reportResolve`, `reportStats` and `replayDownloadByGameId` report a failure through the moderator scope's optional `commandFailed` like the other staff commands (`ModeratorCommandName` gains those five names; `RespInvalidData` on an assign or resolve means another moderator took or closed the report first). The session-scope report reads `reportMyList` and `reportDetails` do the same through a new optional `ISessionResponse.commandFailed` (`SessionCommandName`). `replayDownloadByGameId` first calls the new optional `IModeratorResponse.replayDownloadByGameIdPending(gameId)`, so a stored replay of the same game can't stand in for the answer.
- 6f006db: Add optional trailing request IDs to report list, details, queue, statistics, user-info, assignment, resolution and replay-download commands. Echo each ID on success and failure while preserving existing callback arity and wire messages.
- 3b030e9: The WebSocket service exposes the live connection's endpoint, and `deckShareCreate` and `deckUpload` report a request identity with their replies, so callers can match each answer to the request that asked for it.
- 9e9a1b8: Staff commands report failures through `commandFailed` with the transport reason.

  The Cockatrice 3.1 staff lookups (`reportUserInfo`, `getUserAlts`, `getUserSessions`, `getModeratorLastLogins`, `removeUserAvatar`, `listCardArtRules`) and `getServerStats` now pass the transport reason as `commandFailed`'s fourth argument when the server never answered, and `IDeveloperResponse.commandFailed` gains that optional `failure` argument. `updateServerMessage`, `shutdownServer` and `reloadConfig` report a failure through `IAdminResponse.commandFailed`. `resetUserPassword`'s `onFailure` also receives the transport reason.

### Patch Changes

- 71e044b: Keep a deck's colour identity current after uploads and saves, and show only the colours a deck has on the Decks page.
- 37de814: Deck share and public-deck command failures now carry the transport failure too. A `deckShareCreate`, `deckShareList`, `deckShareDownload`, `deckShareListMine`, `deckShareRemove`, `deckListOtherUser`, `deckSetVisibility` or `deckDownloadPublic` that times out or cannot be sent passes its `CommandFailure` as the fourth argument of `ISessionResponse.commandFailed`, as the staff scopes already do. `deckShareCreate(params, requestId?)` echoes an optional client-only request id to `deckShareCreated` and `commandFailed`, so a caller can drop a cancelled request's late answer. `deckUpload` takes the same optional trailing `requestId`, echoed to `uploadServerDeck` and `deckUploadFailed`.
- 17e2f56: Report force-activation success only for RespActivationAccepted, matching desktop, and remove the duplicate moderator failure mock key.
- 95ab8af: Settle pending commands synchronously before retiring a client, isolate throwing failure callbacks, and prevent old-session command IDs and re-entrant sends from affecting a replacement connection.
- 94ee905: Forward the transport failure reason when the password-salt request fails during account activation.
- 2667f0a: Report a deck list failure when a successful server reply omits the root folder. Clients can retry without replacing the cached library with an empty list.
- 93a7444: Point each npm package to its source directory and README in Cockatrice/Webatrice and to the shared issue tracker.
- 0ef04ca: Use the local hashing library when `crypto.subtle.digest` is unavailable. A server that supports salted password hashing still receives a hash. Serve the app over HTTPS to protect the page itself in transit.
- e4cb559: Update Protobuf and DOMPurify in Sockatrice and refresh Webatrice's runtime dependencies, including React and Redux Toolkit. Datatrice now uses Protobuf and Redux Toolkit 2.17 in development.
- 28a12f6: `IGameResponse.turnReversed` gains an optional third `playerId` argument: the player who sent `Command_ReverseTurn`, taken from the event's `GameEvent.player_id`. The `Event_ReverseTurn` handler now passes it, so a response layer can name the actor instead of guessing.
- 1c6fb09: `IRoomResponse.joinRoom` receives a second, optional `userInitiated` argument: `false` for a server auto-join, `true` when the user asked for the room (including a pending auto-join the user asked for). This lets a client open an auto-joined room without switching to it, as desktop does (`setCurrent = false`).
- 327392b: Report a failed deck upload when the server replies with success but supplies no positive deck ID. Clients can keep the draft and offer a retry.
- acdea99: `ISessionResponse.loginSuccessful` receives the server's `missingFeatures` (Response_Login.missing_features): the features the server supports that the client did not list in `clientfeatures`. Desktop uses it to tell the user a newer client may be available.
- 9641c6d: The `@cockatrice/sockatrice/testing` helpers `makeMockWebSocketInstance` and `installMockWebSocketHarness` now declare their return types, `UnitMockWebSocket` and `UnitMockWebSocketHarness`, both exported. The shapes are unchanged. Under Vitest 5 the inferred types named a type internal to Vitest, so the package's declaration build could not emit them.
- 48ac333: Updated development tools and restored the build order for Sockatrice and Datatrice. Webatrice test helpers now share the workspace Vitest installation.

## 4.3.0

### Minor Changes

- f2ac3f1: Keepalive no longer closes the connection — missed pongs report degraded connection health instead, fixing the silent 5-10-minute disconnects.

  **Why connections were dropping.** The old keepalive tolerated exactly one missed pong per 5s tick and tore the socket down itself (`'Connection timeout'`), with the teardown flagged as intentional so the reconnect logic never engaged — one slow pong or main-thread stall became a permanent, unlogged bounce to the login page. Worse, worker ticks that queued up behind a stalled main thread drained back-to-back afterward, so the tick right after a ping was armed would declare it missed 1-2 milliseconds after it was sent (observed repeatedly in field captures).

  **New policy: the keepalive never self-disconnects.** Without credential retention a self-inflicted disconnect is strictly destructive — a lagged server that recovers resumes the session intact, while a forced close guarantees a manual re-login. The client keeps pinging indefinitely (which both feeds the server's inactivity timer and forces TCP to discover a genuinely dead connection); real death arrives via the socket's own `close`/`error` events, where the existing reconnect handling applies. A tick only counts a miss if the pending ping is at least ~one interval old, neutralizing the burst-drain false positives.

  **Connection health signal.** After two consecutive genuine misses (~10s of silence) the transport reports degraded health through a new optional `onConnectionHealth(missedPongs, silentForMs)` config callback, forwarded to the response layer via the new optional `ISessionResponse.updateConnectionHealth` (backward-compatible — existing consumers are unaffected). Any pong reports recovery.

  **Honest reconnect dead-end.** After a transport-level reconnect the server's fresh identification finds no pending connect options (they are single-use and the app retains no credentials), so the session cannot resume; that path now reads "Connection lost — please log in again" instead of the internal 'Missing connection options'.

  **Code-review refinements.** A main-thread stall queues one worker tick per interval; on drain they fired back-to-back and each armed a ping, so a long stall emitted a burst of `Command_Ping` frames that could trip the server's per-interval flood counter. `tick()` now returns early for a burst-drained tick (a pending ping younger than ~one interval), so only the first drained tick sends — genuine silence still pings every interval as the never-self-disconnect policy intends. The derivable `reportedDegraded` flag and its unreachable reset branch are gone (recovery is derived from the pre-reset miss count). `buildWebSocketUrl` no longer lists a bare `::1` as a local host, since only the bracketed `[::1]` form produces a valid `ws://` URL.

### Patch Changes

- f2ac3f1: Signal when a connection attempt never reaches the server, so the UI can tell a
  reachability problem apart from a server refusal. Both connect paths now raise it:

  - **Main game socket** (`WebSocketService`): a new optional `onConnectionUnreachable`
    fires from `onclose` whenever the socket closes without ever having opened
    (`!hasEverOpened`) — covering offline, DNS failure, refused, TLS reset, and the
    slow ≥5s hang uniformly, since `onclose` is the one terminal event
    (`onerror` always precedes it, and the connect-timer's close lands there too).
    It is suppressed for intentional disconnects, retired/superseded sockets,
    in-flight reconnects, and post-open drops.
  - **Test-connection probe** (`WebClient.testConnect`): its transport-failure
    resolutions (`onerror`, `onclose` before identification, keepalive timeout) also
    raise it via `session.connectionUnreachable()`; a protocol-version mismatch or
    decode failure does not (the server was reached, just incompatible).

  Adds `connectionUnreachable()` to the session response interface
  (`ISessionResponse`).

- f2ac3f1: Never abort a still-`CONNECTING` WebSocket. Calling `close()` on a connecting
  socket _fails_ the connection — the peer sees an abnormal 1006 with no clean close
  frame / FIN — and a reverse proxy that byte-tunnels or terminates the upgraded
  connection then holds the half-dead upstream open until its idle read timeout
  (~60s). That stranded upstream counts against Servatrice's per-IP connection cap
  (`security/max_users_per_address`), so a handful of aborted connects (rapid
  connection tests, superseded probes, retried logins) gets the client refused with
  `TOO_MANY_CONNECTIONS` until the sockets age out.

  Introduces `terminateSocket(socket)` — the mandatory safe close: it defers a clean
  `close()` to `onopen` when the socket is `CONNECTING`, closes immediately when
  `OPEN`, and no-ops when already closing/closed. Routed through every close site
  (the main connection's `closeActiveSocket`, and `WebClient.testConnect`'s
  supersede and resolve paths), with the retired CONNECTING orphan's lifecycle
  handlers detached so its deferred open→close can't emit stray status/reconnect
  events. The connect-timeout keeps its raw abort on purpose (it fires only for a
  socket that never opened, and its `onclose` drives reconnect).

  Note: this stops the client from _leaking_ half-open sockets, but a proxy that
  does not propagate even a clean close (holding every connection until a timeout)
  is a server-side concern — set `server/web_socket_ip_header = X-Real-IP` so the
  cap is per-real-client, and tune the proxy's read timeout.

## 4.2.0

### Minor Changes

- 4396583: Protocol-layer additions for the UI revamp: a heterogeneous bulk counter command, per-command options plumbing, undo-draw detection, reversed zone-view support, and a sanitizer robustness fix.

  - **New `request.game.bulkSetCardCounterEntries`** (+ exported `CardCounterEntry` type): batches per-card `Command_SetCardCounter` entries with heterogeneous `(cardId, counterId, counterValue)` values into a single `CommandContainer`, judge-wrapped per card owner — unlike `bulkSetCardCounter`, which applies one value to every target. Backs the "increment all card counters" context-menu action (Cockatrice `actIncrementAllCardCounters` parity).
  - **Command options plumbing.** `moveCard`, `setCardAttr`, `incCardCounter`, `setCardCounter`, `incCounter`, `setCounter`, `setActivePhase`, and `createArrow` gain a trailing optional `options` parameter (spread into `sendGameCommand`), so callers can attach command options — e.g. grouping actions into one undo step — that previously had no way through. Backward-compatible.
  - **Undo-draw detection.** The `moveCard` event handler inspects the event context for `Context_UndoDraw_ext` and passes a new optional `isUndoDraw` flag to `IGameResponse.cardMoved`, letting consumers log "undoes their last draw" instead of a generic move.
  - **Reversed zone views.** `dumpZone` now forwards the request's `isReversed` flag into the `zoneViewRevealed` response callback (new required parameter on `IGameResponse.zoneViewRevealed`), so bottom-N library views preserve their ordering direction.
  - **Fix: `sanitizeHtml` no longer breaks when imported before a `window` exists** (worker / test import order). DOMPurify is now created lazily and memoized on first use, the link hook (`target="_blank"` + `rel="noopener noreferrer"`) registers defensively, and if no real instance is available the input is returned unmodified rather than throwing.

## 4.1.2

### Patch Changes

- 1aa18d0: Extend the bulk card-action surface to drag-moves, P/T, annotation, and counters.

  `request.game.*` gains four more multi-card commands (one file each, in
  `commands/game/bulk/`): `bulkSetPT`, `bulkSetAnnotation`, `bulkIncCardCounter`, and
  `bulkSetCardCounter`. Each batches one per-card command into a single
  `CommandContainer` and judge-wraps per owner, matching the existing bulk commands.

  webatrice now routes these through the selection instead of acting on one card:

  - **Drag-and-drop** — every drop kind (battlefield reposition, hand/stack/popup
    reorder, and cross-zone) moves the whole selection via `bulkMove`. The dragged
    card alone is the unchanged single-card case.
  - **Set P/T** and **Set annotation** (card menu) apply the entered value to every
    selected card.
  - **Counters** — the inline +/- delta and the "Set counter" prompt apply across the
    selection.

  A multi-selection only takes effect when the acted-on card is part of it; otherwise
  each action behaves exactly as before on the single card.

- 1aa18d0: Own the bulk card-command surface and the canonical zone-name wire constants.

  `ZoneName` (and `ZoneNameValue`) — the server-defined zone wire strings
  (`table`/`grave`/`rfg`/`hand`/`deck`/`sb`/`stack`) — now live here and are exported
  from the package entry, since they are a protocol concern rather than a store one.

  A new `commands/game/bulk/` module exposes the multi-card commands on
  `request.game.*` — `bulkTap`, `bulkDoesntUntap`, `bulkFlip`, `bulkPeek`, `bulkMove`
  (one file per command). Each applies Cockatrice's collective rule (e.g. any untapped
  => tap all), skips no-op cards, and batches every per-card command into a single
  `CommandContainer` (one `cmd_id`, one atomic server response), grouping foreign-owner
  commands under one `Command_Judge` per target. Also adds `moveTargetPlayerId` (the
  Servatrice non-table move-routing rule) and the `CardLocation` / `BulkMoveDestination`
  / `JudgeTarget` types. These previously lived in webatrice; relocating them keeps the
  Cockatrice command surface defined once in the protocol layer.

## 4.1.1

### Patch Changes

- db03477: Let judges act on any player's cards, routing every action through Command_Judge.

  A judge can already join/create a game as judge, and drag opponents' cards, but
  the card context menu was hard-gated to owned cards. The writeable menu (play,
  move, tap, flip, face-down, doesn't-untap, P/T, annotation, counters, peek,
  attach) now opens on any card for a judge — parity with Cockatrice's
  `writeableCard = getLocalOrJudge()`.

  Because the per-card commands (`setCardAttr`, `flipCard`, `incCardCounter`,
  `setCardCounter`, `attachCard`, `revealCards`) carry no player id, a judge acting
  on a card they don't own now wraps the command in `Command_Judge(target_id=owner)`
  so the server executes it as the owner — exactly as Cockatrice's centralized
  `PlayerActions::sendGameCommand` does. `moveCard` is wrapped too (for correct
  forced-by-judge attribution and owner-context permission checks). Play is wrapped
  as well: a judge plays a foreign card onto its owner's table (the play path now
  targets the owner tree rather than the local player), matching Cockatrice — where
  play is gated only by `getLocalOrJudge()` with no extra restriction.

  The owner-routing and judge-wrap rules are applied uniformly across _every_
  interaction path, not just the card menu: drag-and-drop, multi-select bulk tap/move,
  double-click tap, double-click play, and the "Move to library at position…" dialog
  all resolve the move target via the owner tree and wrap foreign-card commands the
  same way. Own-card actions are unchanged and still sent bare.

## 4.1.0

### Minor Changes

- 63e77cb: Fix the View Library flow so the deck's cards are actually revealed.

  Opening "View library…" now sends `Command_DumpZone` and consumes the
  `Response_DumpZone` card list the server returns to the requester, routing it
  into the store (new `ZoneEntry.revealedCards` with `zoneViewRevealed` /
  `zoneViewCleared` reducers and a `getRevealedCards` selector). The popup reads
  the revealed cards from the store and renders them face-up, and a Cockatrice-
  parity "Shuffle on close" checkbox (deck only, default on) sends
  `Command_Shuffle` when the view is closed.

  Also stops pre-bundling the `@cockatrice/*` workspace packages in webatrice's
  vite `optimizeDeps` so `npm run start` reliably reflects dependency rebuilds
  instead of serving a stale pre-bundle.

## 4.0.1

### Patch Changes

- 2d235dc: Consolidated E2E docker infrastructure across the monorepo:

  - **Shared compose stack.** E2E docker stacks merged into a single `docker/servatrice/` directory at the monorepo root. Each package keeps only a tiny per-package env file (compose project name + host port) and invokes the shared compose via `docker compose --env-file <pkg>/.env.e2e -f ../../docker/servatrice/docker-compose.e2e.yml ...`. One servatrice image tag, one schema, one ini.
  - **`servatrice.sql` from the image.** The init SQL now comes from the pinned `ghcr.io/cockatrice/servatrice` image (extracted by a `servatrice-sql` sidecar into a shared volume mounted at `/docker-entrypoint-initdb.d/`) instead of the Cockatrice submodule. Image tag is the single source of truth — schema and binary can't drift. The submodule still materializes `libcockatrice_protocol/` for proto generation.
  - **Image tag in env.** The servatrice image tag moved out of `docker-compose.e2e.yml` into the root `.env.e2e` (substituted via `${SERVATRICE_IMAGE}`). Bumping the Servatrice release is now a one-line edit at the monorepo root.
  - **Env files at package root.** Per-package env files moved from `packages/<pkg>/e2e/docker/.env` to `packages/<pkg>/.env.e2e`. The `.env.e2e` suffix (not plain `.env`) prevents Vite/vitest from auto-loading the compose vars during dev/test/build.

  After pulling, run `docker volume prune` once to clean up the old project-prefixed volumes (`webatrice-e2e_webatrice_e2e_mysql`, `sockatrice-e2e_cockatrice_e2e_mysql`); the new stacks use `*_mysql_data`. The shared ini sets `maxnamelength=16` (was 12 for Sockatrice) — Sockatrice's 10-char generated usernames still fit, no behavioral change.

## 4.0.0

### Major Changes

- **Monorepo unification.** Sockatrice is now developed alongside Datatrice and Webatrice in the [Webatrice monorepo](https://github.com/Cockatrice/Webatrice) at `packages/sockatrice/`. Sockatrice and Datatrice share a major version from this release forward; subsequent releases cascade per [Changesets](../../.changeset/README.md) (`updateInternalDependencies: minor`).
- **Distribution moved to GitHub Packages.** Published under the `@cockatrice` scope at `https://npm.pkg.github.com`. The previous frozen-tarball-on-GitHub-Releases flow is discontinued. Consumers configure their `.npmrc` with `@cockatrice:registry=https://npm.pkg.github.com` and authenticate with a PAT that has `read:packages`.
- **Proto sourcing is now monorepo-shared.** The Cockatrice submodule is consolidated at the workspace root (`vendor/cockatrice`) with a broadened sparse-checkout that serves both Sockatrice's `libcockatrice_protocol/` and Webatrice's flag SVGs. `buf.gen.yaml` resolves proto sources via `../../vendor/cockatrice/...`. The package's `prepare` + `proto:submodule` scripts are removed; the root `assets:submodule` + the package's `prebuild` together cover what `prepare` used to do.

### Notes

- No functional changes to the WebSocket client, protobuf bindings, command/event surface, or `IWebClientResponse` contract. `PROTOCOL_VERSION` is unchanged at 14.
- The published `.d.ts` bundle is unchanged. Consumers upgrading from 3.x to 4.0 should see no source-level breakage; the major bump reflects the distribution and unification changes described above.
