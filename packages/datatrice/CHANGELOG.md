# @cockatrice/datatrice

## 5.1.0

### Minor Changes

- 37e2c32: Fixed “Cannot find module 'redux'” type errors from React Redux when npm installs Datatrice with `--install-strategy=nested`.

  `redux` is now a required peer dependency, which npm installs by default. Other package managers may ask you to add it, even if you don't use React. `@cockatrice/datatrice/react` needs Redux 5, as React Redux 9 does. Projects that only use the core library can keep an existing Redux 3 or 4, because Datatrice now takes its Redux types from Redux Toolkit.

- c80676f: TypeScript libraries can now re-export the `Actions` and `Selectors` of `server`, `rooms` and `games` with their inferred types, without error TS2883. Update both packages together for the complete fix. Existing types and runtime code are unchanged.

  New type exports:

  - `@cockatrice/sockatrice/types`: `AdminCommandName`, `CommandFailure`, `LocalLoginFailure`, `LoginSuccessContext`, `ModeratorCommandName`, `PendingActivationContext` and `StatusEnum`. `CommandFailure` and `StatusEnum` are types only here. Use `WebsocketTypes` for their values.
  - `@cockatrice/datatrice`: `EventTime`, `JoinedGames`, `JoinedRooms`, `PrivateMessage`, `RoomsStateMessages`, `RoomsStateRooms`, `RoomsStateSortGamesBy`, `RoomsStateSortUsersBy`, `ServerLatency` and `ServerStateSortUsersBy`.

### Patch Changes

- 0b27706: The game log now names the player whose zone a card enters or leaves. It only reports a change of control when a card moves between players’ battlefields.
- c4fc872: The game log says "1 counter" or "2 cards" in place of "counter(s)" and "card(s)". Looking at the bottom cards of a library is no longer logged as looking at the top, and the sideboard is named instead of "custom zone 'sb'". When a card leaves another player's hand, graveyard or sideboard, the log now says whose it was.
- 5dc774a: Keep cards in open library views at their correct positions after draws, moves and reorders. Discard old positions after shuffling, taking a mulligan or conceding. Keep read-only reveals separate so they cannot replace an open library or change which card a position refers to.
- db7c705: Moved development, CI and releases to Node.js 26. The core libraries still support Node.js 20.19.0 and later.
- 5d3f675: Updated the `typescript-eslint` development dependency to 8.79.0 across all three packages.
- 2356e44: Built the published library types with TypeScript 7. The types themselves are unchanged and still work with TypeScript 6.
- 76bddef: Switched development typechecks, the library declaration script and the app’s translation checks to TypeScript 7.

## 5.0.0

### Major Changes

- 09f5f21: Sign in with typed or saved passwords on Servatrice 3.1, including strict servers, while retaining support for 3.0. Registration, password changes and resets create verifiers on servers that support them. Login failures now show the server's reason and any retry time.

  Sockatrice and Datatrice require Node.js 20.19.0 or later. `ISessionResponse.loginFailed` now receives an optional `LoginFailure` object. Existing handlers that take no arguments still work. Registration failures can also include a response code. Sockatrice now exports `buildWebSocketUrl(host, port)` for callers that need to compare server endpoints. Set the optional `LoginConnectOptions.requirePasswordHash` flag to reject direct password transmission if login capabilities differ from a previous probe. When activation succeeds without a supplied password or hash, Sockatrice disconnects and waits for an explicit sign-in.

  Datatrice adds failure details to server state. Its login success action no longer contains a reusable password credential. Synchronous subscribers that save credentials must call `withLoginCredential(store, loginId, receive)` during dispatch.

- a01de26: Correct the return types of `server.Selectors`. Strict TypeScript consumers must handle `null` for missing server, user, login, registration, staff, deck, replay and report data. `getSupportsPasswordHash` returns `undefined` until the server reports its capability.

  `getBanHistoryByUser`, `getWarnHistoryByUser` and `getAdminNotesByUser` return `undefined` until the store has a result for that user. Once loaded, a history can be an empty array and a note can be an empty string. Runtime values are unchanged.

- 0566808: Correct the TypeScript declaration for `WebClientContext`. Without a `WebClientProvider`, `useContext(WebClientContext)` returns `null`. The `useWebClient()` hook still throws in that case.
- 928ce0d: Use Sockatrice and Datatrice 5.x together with `@bufbuild/protobuf` 2.17.0 or later in the 2.x line. Both libraries now publish declarations that work with TypeScript's Bundler and NodeNext resolution modes.

  Datatrice still supports Redux Toolkit 2.11.2. Its React entry point requires React 18.2 or 19 and React Redux 9.1 or later in the 9.x line. The Sockatrice testing entry points require Vitest 5.1.2 or later in the 5.x line. These peers are optional for core use.

### Minor Changes

- 49ddf91: Implements Sockatrice's new command-failure callbacks as signal actions carrying the response code and transport reason: `server/deckListFailed`, `deckDownloadFailed`, `deckUploadFailed` and `rooms/joinRoomFailed`, `createGameFailed`. `rooms/joinRoomFailed` carries `userInitiated` (new `JoinRoomFailedPayload` type). `moderatorCommandFailed` and `adminCommandFailed` now carry the transport reason too. New `getNotifications` and `getServerShutdown` selectors expose the `Event_NotifyUser` and `Event_ServerShutdown` messages the server slice already stored.
- 9783ccb: `ZoneEntry.name` is now typed as a builtin zone name or any other string, since a server may add custom zones beyond the seven builtins; the game state already kept them.
- 73cb74f: Carry optional deck-selection request IDs through success and failure actions so consumers can identify stale outcomes. Request IDs are not persisted in game state.
- 6858f2f: The games slice now stores the deck Servatrice returns for the local player's deck selection (`deckSelected` → `PlayerEntry.deckList`, action type `games.Types.DECK_SELECTED`). A client can show the loaded deck and edit its sideboard plan before the game starts, as desktop does. A failed deck selection dispatches the `games.Types.DECK_SELECT_FAILED` signal (`GameCommandFailedPayload`) with the response code and, when the server never answered, the transport reason.
- 96ba613: Handle Sockatrice's new `deckUpdate` answers. `updateServerDeck` dispatches `deckUpdated`, which replaces the deck's entry in the storage tree by id (the server re-derives its name), and `updateServerDeckFailed` dispatches the `deckUpdateFailed` signal (`DECK_UPDATED` / `DECK_UPDATE_FAILED`).
- 5ceebd0: Preserve the explicit deck-selection flag on player-properties actions for game listeners, including selections with unchanged deck hashes and playmats.
- 244cdeb: Every game log line (`GameMessage`) now carries `gameSeconds`, the game time when it was logged, for desktop's "Use game time instead of local time in game logs". As on desktop, the game clock runs on from the server's last `seconds_elapsed`: games record when it arrived (`GameEntry.secondsElapsedAt`), and replays set it from each recorded container through `replayGameTimeSynced` (the new `games.Types.GAME_TIME_SYNCED` action).
- 1cd1d60: Dispatch next-turn success and failure signals carrying optional request IDs without storing correlation or changing game state.
- 13bbecb: `server.info.supportsPasswordHash` (selector `getSupportsPasswordHash`) holds whether the connected
  server advertised password hashing, from the new optional third `updateInfo` argument. It is
  `undefined` until reported (not yet known), like a host's `supportsHashedPassword`; the field and
  argument are additive. `accountEditChanged` no longer blanks profile fields the edit did not carry. `accountActivationFailed`
  optionally carries the transport `CommandFailure` on `ACCOUNT_ACTIVATION_FAILED`.
- 3c97444: Playmats and connection latency. `games.Selectors.getPlayerPlaymat(state, gameId, playerId)` returns the playmat a player's properties announce (Cockatrice 3.1 #7101) as a `games.Playmat` with its crop clamped to the server's ranges, or `null` when none is set; the result keeps its reference until the playmat changes. `games.playmatFromParams`, `games.clampPlaymatParams` and `games.DEFAULT_PLAYMAT_PARAMS` are exported. Round-trip stats from Sockatrice's `updateLatencyStats` are stored in `server.latency` and read with `server.Selectors.getLatency`.
- 1a9476e: Replay games in the games slice.

  `games.Actions.replayGameLoaded({ gameId, gameInfo })` creates (or, for a rewind, resets) a local game a replay is played back into: no local player, an omniscient spectator, flagged `replay: true`, with desktop's "You are watching a replay of game #N." log line, logged when the replay opens; a rewind clears the log without repeating it. `replayGameUnloaded({ gameId })` removes it. `GameResponseImpl` dispatches both from Sockatrice's `WebClient.loadReplayGame` / `unloadReplayGame`. Replay games survive `clearStore` and disconnects, stay on the board with "The game has been closed." when the recorded `Event_GameClosed` arrives, never raise the incoming-reveal dialog, and are left out of `getActiveGameIds` / `getActiveGames` so they get no game tab.

  New `server.Actions.replayListFailed({ responseCode, failure })` signal (`server.Types.REPLAY_LIST_FAILED`), dispatched when the replay list request is rejected or never answered.

- 451049e: Carry optional replay-list request IDs on success and failure actions so consumers can correlate refresh outcomes without storing request identity in domain state.
- 0b0ddca: Carry optional report request IDs through response handlers and store actions so views can settle their own outcomes. Keep request identity out of report data and preserve the existing user-investigation privacy guard.
- 1b969f0: State for user reports and the moderation queue (Cockatrice 3.1). `server.reports` holds the caller's reports and the moderator queue as id lists over shared rows, full report details with chat log and comment thread, queue statistics and the last replay fetched by game id, with selectors (`getMyReports`, `getReportQueue`, `getReportDetails`, `getReportQueueStatusCounts`, `getReportStats`, `getReportReplay`, …). Assign and resolve confirmations update the stored row. A new download request drops the stored replay. Report-read failures raise the new `sessionCommandFailed` signal (`Types.SESSION_COMMAND_FAILED`), and `Types` gains `REPORT_ASSIGNED`, `REPORT_RESOLVED` and `REPORT_REPLAY_DOWNLOADED` so views can react to those answers. The reported user's history is the Moderation page's `ReportUserInfo` lookup, read with `getUserInvestigation`. `REPORT_RESOLVED` / `REPORT_COMMENT` notifications also raise `getLastReportNotice`, so views can pop up and refresh. `server.filterReports`, `countReportStatuses` and `isReportOpen` mirror desktop's queue filter and gating.

  Game chat lines (`GameMessage`) now carry the optional `senderName` captured when the line arrived, so a report's attached chat keeps a player who has since left. `games.Selectors.getMessages` returns `GameMessage[]` for an unknown game instead of a card-typed empty array.

  `ReportStatus` is also exported from the package root, like `ServerCapability`: inside the `server` namespace the bundler emits a const-and-type pair as a type only.

- 5ca764d: Server capability gating, login rejection codes and the 3.1 protocol events.

  `server.Selectors.supports(state, server.ServerCapability.X)` tells whether the connected Servatrice offers a 3.1 feature family (`REPORTS`, `MODERATION_TOOLS`, `CARD_ART`, `PLAYMATS`, `DECK_SHARING`, `DEVELOPER_ROLE`), inferred from the version string it identifies with, since the protocol has no feature list and `protocol_version` is 14 on both 3.0 and 3.1. Each family has its own minimum, down to the 3.1 beta that introduced it (card art beta.2; reports, moderation tools and playmats beta.8; developer role beta.12; deck sharing beta.13), and the 3.1.0 release outranks every beta. Unknown versions answer `false`. `parseServerVersion` and `serverSupports` are exported for non-store callers.

  `loginFailed` now records the rejecting response code in the optional `server.loginFailureCode` (`getLoginFailureCode`), cleared on the next connection attempt and kept through the disconnect that follows a rejected login. `Event_GameLogNotice` `UNDO_DRAW_FAILED` appends desktop's "<player> failed to undo their last draw." to the game log; unknown notice types are dropped. `adjustMod` leaves a role unchanged when its flag is omitted, as Servatrice does (promoting to moderator no longer clears judge locally), and applies the new developer flag; new `getIsUserDeveloper` selector. A refused 3.1 query dispatches the `sessionCommandFailed` / `moderatorCommandFailed` signal (`SESSION_COMMAND_FAILED`, `MODERATOR_COMMAND_FAILED`) with the command, response code and target, so a view can show desktop's error state instead of loading forever.

- 3b030e9: Deck-share creation and deck-upload results carry their request identity. Deck-tree updates keep folder visibility. Redux DevTools is off in production builds, and diagnostic exports redact share tokens and deck contents.
- e9f045a: Store the results of the Cockatrice 3.1 staff tools.

  `attachResponseHandlers` now implements the moderator investigation, card-art rule and developer responses. `server.staff` holds one active investigation (`ReportUserInfo`, alts, sessions), staff last logins, card-art rules and the latest server stats snapshot, read through `getUserInvestigation`, `getModeratorLastLogins`, `getCardArtRules` and `getServerStats` (lists are `null` until loaded). `userAvatarRemoved` drops the cached avatar of that user. `DeveloperResponseImpl.commandFailed` dispatches a new `developerCommandFailed` signal (`server.Types.DEVELOPER_COMMAND_FAILED`), alongside the moderator and admin ones. `ServerCapability` is also exported flat from the package root, because the namespace bundle kept only its type. A password reset's temporary password never enters the store.

  Consumers dispatch userInvestigationStarted({ userName }) before the three investigation requests. This replaces server.staff.investigation with that target and empty results, immediately discarding earlier private data. Selectors and response handlers ignore other targets, keeping late private payloads out of results and action snapshots.

  Card-art add/remove acknowledgements are signals (CARD_ART_RULE_ADDED / CARD_ART_RULE_REMOVED); only the authoritative list response changes the cached rules. Webatrice re-lists after mutations, as desktop does.

- 560ad90: Stores Cockatrice 3.1 deck sharing (#7241). The server slice keeps the caller's share links (`deckSharesMine`, selector `getDeckSharesMine`, emptied by `deckShareRemoved`) and other users' public deck trees (`publicDecks`, selector `getPublicDecks(state, userName)`). A visibility change updates the stored deck tree's public bit for the deck or folder. New signal actions `deckShareCreated`, `deckShareListed`, `deckShareDownloaded` and `publicDeckDownloaded` report the one-off answers; failures arrive through the existing `sessionCommandFailed`. `deckShareCreated` carries the optional `requestId` of the request it answers; it is never stored. Deck upload success and failure actions carry the optional `requestId` too.
- 7a748cb: Expose the server session epoch and selector for session-scoped consumers. Carry optional request identities on outcome actions without storing correlation state, and retain join-game transport failure reasons for UI translation.
- 1110945: Echo optional client-only request identities for moderation queries, role changes, log searches and their user-info prerequisite. Carry identities on success and failure actions without adding them to stored domain data. Existing callers can omit correlation.
- 6937cc8: Carry optional join-game request IDs through response actions and retain the failed request ID on rooms.joinGameError, so game lists can identify their own errors without matching room or game IDs.
- 2a8653d: Expose a client-only zone reorder action guarded by an exact permutation of the current card IDs. Local hand sorting preserves card data and counts, and later server events continue to update the reordered list.
- 5f0edff: New `server/moderatorCommandFailed` and `server/adminCommandFailed` signal actions carry failed moderator/admin commands to the UI, `server/getUserInfoFailed` does the same for a failed user-info lookup, and `server.Selectors.getWarnListForUser` returns the official warning reasons Servatrice offered for a user. `adjustMod` now also refreshes the user's profile snapshot, so an open profile shows the new role. `ServerCapability` is now also exported from the package root, because the `server` namespace's type bundle kept only its type.
- 7848220: Room and chat state for desktop-parity failure feedback.

  **Room join failures.** `rooms.joinRoomFailed` is now a slice reducer: `rooms.joinRoomError` (`{ roomId, responseCode, failure? }`) holds the failed user-initiated join for the lobby's dialog (a failed autojoin, `userInitiated: false`, is left out as desktop shows no message for it), read with `rooms.Selectors.getJoinRoomError` and cleared with `rooms.Actions.clearJoinRoomError`.

  **Room chat.** Messages from users on your ignore list are dropped as they arrive, history included, as desktop `TabRoom::processRoomSayEvent` does (inbound `addMessage` now goes through a `rooms/roomSayReceived` listener). A flood rejection appends a client notice line (`Message.notice === 'chatFlood'`); a message the server never answered appends a `'notSent'` line carrying `Message.failure`. Both dispatch `rooms.Actions.roomSayFailed` with the unsent text.

  **Private conversations.** `server.privateChatNotices` records lines desktop `TabMessage` appends to a conversation: a rejected or unanswered message (recipient ignores you, recipient offline, flooding, or `'notSent'` with the `CommandFailure`) and the partner leaving or rejoining the server while a conversation is open. `server.Selectors.getPrivateConversation(state, name)` returns messages and notices in order; `server.Selectors.getIsUserOnline(state, name)` exposes known presence. `server.Actions.privateMessageFailed` carries the unsent text.

  **A user's games.** `server.gamesOfUserStatus` tracks each "Show games" request as loading, loaded or failed (with the response code and `CommandFailure`), read with `server.Selectors.getGamesOfUserStatus`; `server.Selectors.getGamesOfUser` lists the games. Each game's type now resolves through its own room's game types; the merged map let one room's type ids shadow another's.

- e987934: Add typed game-log descriptors (`kind` and `params`) and persist them as
  `GameMessage.descriptor` so hosts can translate events and classify their tone
  without inspecting English text. Existing text-only entries remain supported.

  `LogEntry.text` is deprecated, marked with JSDoc `@deprecated`, and retained for
  one release together with its legacy English segments. `classifyLogTone` is
  also deprecated in favor of `logTone(entry.kind)`. No text field is removed.

  Game-log and game-clock actions now capture `timeReceived` in their payload at
  action creation, preserving existing action-creator calls and allowing explicit
  timestamps. Reducers use that captured value rather than reading the clock.

  Match desktop departure behavior: preserve the stored name verbatim, including
  an empty name, and ignore events for missing players. This replaces the former
  leave-only `Unknown player` fallback (desktop `message_log_widget.cpp:444` and
  `game_event_handler.cpp:469`).

### Patch Changes

- 1c6fb09: The `rooms/joinRoom` action payload carries an optional `userInitiated` flag from Sockatrice, `false` for a server auto-join, so the UI can tell an auto-join from a room the user asked for.
- 4eb4a0d: A deck storage upload or update acknowledgement no longer erases the deck's stored metadata. Servatrice answers with only the id, name, upload time and visibility, so the colour identity, banner and tags the client already holds are kept.
- 03d7aba: Keep folders and their contents visible when moving or deleting a deck that shares a folder's numeric ID.
- 5728f00: The game listeners are split by domain (zones, cards, counters, arrows, players, phases) with their planning moved into pure, tested helpers; every game event dispatches the same actions as before.
- 19f357e: Internal: the game log's "has left the game" line has one formatter, in `messageLog.ts`, instead of a live copy in the reducer helpers and a dead one in the log module. The logged text and segments are unchanged.
- f3f9cee: Mark private-message recipients offline when the server responds with RespNameNotFound.
- 6255334: Fix `WebClientProvider` on React 18.2 so children can read the supplied client through `useWebClient()`.
- 2222850: Show incoming reveal windows during replay playback unless the event's optional replay options request skipping them. Preserve live reveal behavior, reveal logging, and zone-view seeding when a replay window is skipped.
- 4a8266d: Remove drawn cards from the library's known cards so repeated Undo Draw actions and automatic top-card reveals keep hand and library counts accurate.
- 6452492: Invalidate the cached self profile after a successful account edit so later views cannot reuse stale account details.
- 621d051: Give each loaded empty report list a distinct memoized result so report screens finish loading and can refresh.
- 93a7444: Point each npm package to its source directory and README in Cockatrice/Webatrice and to the shared issue tracker.
- 762b46c: Remove unreachable card-field defaults and enforce exhaustive reveal-log handling. Strengthen response-bridge integration assertions for dispatched actions and resulting moderation state.
- e4cb559: Update Protobuf and DOMPurify in Sockatrice and refresh Webatrice's runtime dependencies, including React and Redux Toolkit. Datatrice now uses Protobuf and Redux Toolkit 2.17 in development.
- 28a12f6: "X reversed turn order" now names the player who reversed it rather than the active player. `GameResponseImpl.turnReversed` forwards the new optional `playerId` into the `turnReversed` action, and, like desktop, the message-log listener logs nothing when the event carries no actor or names no seated player.
- 3f16010: Preserve room names returned with a user's games and register opened private chats so presence notices appear before the first message. Closing a private chat clears its conversation and stops presence notices until it is reopened.

  Record private-message receipt times in the response handler and expose them through the message and conversation selectors for report chat logs. Private messages and their reducer actions require caller-supplied timestamps; the reducer never reads the clock.

- 48ac333: Updated development tools and restored the build order for Sockatrice and Datatrice. Webatrice test helpers now share the workspace Vitest installation.
- Updated dependencies [09f5f21]
- Updated dependencies [49ddf91]
- Updated dependencies [71e044b]
- Updated dependencies [37de814]
- Updated dependencies [17e2f56]
- Updated dependencies [1110945]
- Updated dependencies [7a748cb]
- Updated dependencies [95ab8af]
- Updated dependencies [94ee905]
- Updated dependencies [2667f0a]
- Updated dependencies [65c122c]
- Updated dependencies [93a7444]
- Updated dependencies [5f0edff]
- Updated dependencies [928ce0d]
- Updated dependencies [0ef04ca]
- Updated dependencies [e4cb559]
- Updated dependencies [28a12f6]
- Updated dependencies [7848220]
- Updated dependencies [13bbecb]
- Updated dependencies [1c6fb09]
- Updated dependencies [9783ccb]
- Updated dependencies [73cb74f]
- Updated dependencies [5c2f719]
- Updated dependencies [30c3f77]
- Updated dependencies [96ba613]
- Updated dependencies [327392b]
- Updated dependencies [5ceebd0]
- Updated dependencies [3c97444]
- Updated dependencies [acdea99]
- Updated dependencies [d35691a]
- Updated dependencies [1cd1d60]
- Updated dependencies [5ca764d]
- Updated dependencies [7a93351]
- Updated dependencies [a3f88c5]
- Updated dependencies [097bad6]
- Updated dependencies [c1faeb4]
- Updated dependencies [dd6fcaa]
- Updated dependencies [6f006db]
- Updated dependencies [3b030e9]
- Updated dependencies [9e9a1b8]
- Updated dependencies [9641c6d]
- Updated dependencies [4938270]
- Updated dependencies [48ac333]
  - @cockatrice/sockatrice@5.0.0

## 4.5.0

### Minor Changes

- f2ac3f1: Store performance overhaul for busy servers: joining a thousand-game room no longer freezes the main thread.

  **Dev invariant checks disabled.** `storeMiddlewareOptions` now sets `immutableCheck: false, serializableCheck: false`. Every slice holds raw protobuf messages at server scale by design (game lists, user lists, board state), and RTK's dev-only checks deep-walk the entire state on every dispatch — O(state) per dispatch, measured at multiple seconds per walk and minutes of cumulative main-thread blockage during a busy-server join. Scoped `ignoredPaths` were tried first and proved whack-a-slice (each un-listed proto-heavy slice re-created the hang, and host-supplied extension slices can't be pre-listed). Immer already guarantees reducer immutability; production builds strip these checks regardless. `isSerializable` remains exported for consumers who re-enable a scoped check.

  **Game-list batching.** One `Event_ListGames` frame used to fan out into one dispatch per game (thousands during a join snapshot), invalidating the memoized room selectors once per game. The listener now applies the whole frame through a single `roomGamesBatchApplied` action with an ordered changes list, preserving exact per-game upsert/remove/merge semantics — one dispatch, one selector invalidation, one render per frame.

  **Cheaper and deduplicated sorts.** String sorts share a prebuilt `Intl.Collator` instead of per-comparison `localeCompare` (same default-locale ordering). The three room-games selectors (`getSortedRoomGames` / `getFilteredRoomGames` / `getRoomGameCounts`) are now layered over a single sorted base — one materialization + sort per frame instead of three; the filtered list returns the same array instance as the sorted list when filters are at defaults, and counts derive in O(1).

  **Bounded notifications.** `state.notifications` was the one unbounded collection left (grew monotonically per session); it now trims at `MAX_NOTIFICATIONS` (200), mirroring the existing message-log caps.

  **Code-review refinements.** `getRoomGameCounts` gets a `resultEqualityCheck` so count badges don't re-render each frame, and `roomGamesBatchApplied` shares one implementation with the single-game case reducers.

- f2ac3f1: New `server.connectionHealth` state surfacing the transport's keepalive health signal.

  `SessionResponseImpl` implements the new optional `updateConnectionHealth` response method, dispatching `connectionHealthChanged({ missedPongs, silentForMs })` into a new `server.connectionHealth` field (`missedPongs > 0` = the server is not answering pings while the socket stays open; `0` = healthy). Any `updateStatus` transition resets the field so stale degraded state from a previous socket cannot survive a reconnect. New selectors: `getConnectionHealth` (with a stable healthy fallback for preloaded/partial states that predate the field) and `getIsServerUnresponsive`. The healthy-connection baseline is a single shared constant.

- f2ac3f1: Dev-mode freeze guard: in-place mutation of a stored protobuf message now throws instead of failing as silent staleness.

  **The hazard.** Immer can't draft protobuf-es messages (proto2 builds them with `Object.create(prototype)` for field presence, so `isDraftable` skips them), so a reducer writing `card.x = y` on a stored message goes untracked: the reference never changes and memoized selectors keep serving the cached value. The bug class is real — the clone-and-reassign hardening pass (#49) fixed four shipped instances (`counterSet`, `adjustMod`, `replayModifyMatch`, `playerPropertiesUpdated`) that were found months later, backwards from stale-UI symptoms. With RTK's dev invariant checks off (they deep-walk proto-laden state), nothing guarded the convention.

  **The guard.** A dev-only `freezeMessagesMiddleware` in `createStore` deep-freezes every protobuf message (including nested messages and repeated-field arrays) as it enters state, after each dispatch. Violating writes now throw a `TypeError` at the offending line in dev — including writes from consumer code holding selector-returned references, which Immer's container auto-freeze never covered. Freezing happens at state entry, never at creation, so the build phase (bare `clone()` outputs patched before dispatch, optimistic plain-spread cards) stays mutable until a dispatch lands the object in state.

  **Bounded cost, dev only.** A module-scope `WeakSet` skips already-visited nodes; Immer's path-copying preserves unchanged subtree identity, so each dispatch re-walks only newly created nodes — O(changed path), not the O(state) that forced the invariant checks off. Production builds compile the middleware to a passthrough (`process.env.NODE_ENV`, the RTK convention — bundlers statically replace the expression).

  **Validated at the bridge seam.** A new integration spec drives the response bridge (`attachResponseHandlers`) through the game hot paths — join snapshot, draw, move, `SetCardAttr` clone semantics, bulk untap, reveals with auto top-reveal, counters, player properties, both optimistic-echo branches (re-key migration and in-place position patch), the rooms `updateGames` batch and sparse `UPDATE_ROOMS` merges — plus a whole-store sweep asserting no reachable message is left unfrozen. All probes are proven causally tied to the middleware: running the suite with the guard compiled out fails every test.

- f2ac3f1: In-game steady-state performance: the server's per-second broadcast streams no longer invalidate the render tree.

  **Ping clock split out of the player graph.** Servatrice broadcasts `Event_PlayerPropertiesChanged` carrying only `ping_seconds` roughly once per second for every seated player and spectator — ~5 events/second per open game, doubling with each additional game. That volatile clock lived inside `player.properties`, so every tick cloned the player entry and flipped the `players` reference, re-rendering every `getPlayers`/`getPlayer` subscriber (chat log, battlefield, arrow overlay, board cells) several times a second. The clock now lives in a top-level `GamesState.pings` sibling map, outside the game graph entirely: `playerPropertiesUpdated` routes a set `pingSeconds` there and, when the update carries nothing else (an `isPingOnlyUpdate` allowlist of ping_seconds plus the redundant player_id, matching the documented ping-tick wire shape), returns without touching `player.properties` — the `games` map and every game/player reference stay identical, so the tick stream invalidates nobody. Mixed payloads keep the existing sparse-merge semantics plus the pings write. New selectors `getPings(gameId)` and `getPlayerPing(gameId, playerId)` read the sibling map and are the authoritative read path; the `properties.pingSeconds` snapshot inside the graph is stale after join by design. Field-measured: ~290 ping events/minute that previously drove 13-20s/minute of main-thread long tasks now drive under one second per minute.

  **No-op room re-broadcasts skipped.** Servatrice re-sends `Event_ListRooms` every few seconds whether or not anything changed. The `updateRooms` listener now compares the sparse-merge result against the stored room (protobuf `equals`, plus order and gametype map) and skips the `roomUpserted` dispatch when nothing changed, so steady-state broadcasts stop flipping room references and re-rendering rooms subscribers.

  **Code-review refinements.** The volatile ping clock lives in a top-level `GamesState.pings` sibling map instead of inside `GameEntry`, so a ping-only tick flips no game-graph reference — `getGame` / `getActiveGames` / `getActiveGameIds` subscribers are untouched, not just the players graph. `Enriched.GameEntry` is unchanged from before the ping-split work. The ping-only fast path is a named `isPingOnlyUpdate` predicate (set fields ⊆ `ping_seconds` + the redundant `player_id`) rather than a field-by-field scan. The no-op room-broadcast skip compares `gametypeMap` by value (a fresh map is allocated whenever the broadcast carries a gametype list, so the old reference check never fired the skip).

- f2ac3f1: Sort user and game lists using the active UI language's collation instead of the OS/browser default.

  **datatrice.** `SortUtil` now accepts an optional BCP-47 `locale` (per-locale `Intl.Collator` cache; `undefined` keeps the environment default). The server slice gains a `locale` field and a `setLocale` action (preserved across `initialized`/`clearStore`/`disconnected` resets so it survives a reconnect), and the memoized sorted selectors (`getSortedUsers`/`getSortedBuddyList`/`getSortedIgnoreList`, `getSortedRoomGamesBase`/`getSortedRoomUsers`) take `locale` as an input so a language change re-collates immediately rather than waiting for the next roster/sort change.

  **webatrice.** A `useSyncLocaleToStore` hook mirrors the active i18next language (normalized via `toBcp47`) into `server.locale` on mount and on every language change. The app's `<Suspense>` boundary moved from inside `AppShell` up to `index.tsx` — below `DatatriceProvider`/`WebClientProvider` but above all of `AppShell` — so a translation-load suspension (a non-bundled language fetching its namespace) resolves to that fallback without tearing down and reconstructing the `WebClient` singleton. Loading UX is unchanged.

  **ICU fallback.** When an ICU message fails to parse or format — e.g. a malformed Transifex translation such as a missing `select` comma or localized ICU keywords — the i18next-icu `parseErrorHandler` now re-renders it from the bundled, validated English source instead of emitting the raw `{…}` template to users. A failing English source (our own bug) is left visible rather than masked.

### Patch Changes

- f2ac3f1: Track whether the most recent connection attempt never reached the server, for
  the login screen's reachability hint. `SessionResponseImpl.connectionUnreachable()`
  dispatches a new `connectUnreachable` action; a `connectUnreachable` boolean on
  `ServerState` is set by its reducer and exposed via the `getConnectUnreachable`
  selector.

  The flag reflects only the latest attempt: it is cleared at the start of every
  attempt — both `connectionAttempted` (login/reconnect) and `testConnectionStarted`
  (the known-hosts probe) — and carried through the `disconnected()` rebuild that
  accompanies the failure. That carry is load-bearing: the failure's own DISCONNECTED
  triggers the listener-dispatched `disconnected()` rebuild in the same tick, which
  would otherwise reset the freshly-set flag before any component reads it.
  `clearStore`/`initialized` deliberately reset it to `false`.

- f2ac3f1: Carry `testConnectionStatus` through the `disconnected()` / `clearStore()` reset
  reducers (like `status` and `locale`) so a transient game-socket drop no longer
  nulls the login screen's connection-probe result. Previously these resets
  rebuilt server state from scratch and wiped `testConnectionStatus` to `null`,
  which disabled the login button (LoginForm gates on `'success'`) and fired a
  known-hosts recovery effect that opened a fresh probe WebSocket on every
  disconnect. Repeated disconnects produced a burst of probe sockets that, behind
  the same public IP as the game socket and other tabs, exceeded Servatrice's
  per-IP connection cap (`security/max_users_per_address`, default 4) and got
  refused with `TOO_MANY_CONNECTIONS` (self-healing only once idle sockets aged
  out ~60–120s later). The probe result now survives a transient drop, so the
  login button stays enabled and there is nothing for a recovery effect to
  recover.

## 4.4.0

### Minor Changes

- 4396583: State-layer support for the UI revamp: optimistic card moves, a segmented Cockatrice-parity message log, reveal/peek plumbing, private-chat selectors, and a batch of reducer fixes. Unit test coverage is now ~90%.

  **Optimistic mutations.** New `store/games/optimistic.ts` registry (`beginOptimistic` / `isOptimisticPending` / `consumeOptimistic` / `rollbackOptimistic`, key builders `moveOpKey` / `attrOpKey`). The `cardMoved` listener consumes matching pending ops so the server echo of a cross-zone move is not double-applied, reconciles server-corrected positions/ids (a cross-player table-to-table move migrates the optimistic entry to the server's new card id, preserving client-tracked fields like the owner annotation), and the wire layer rolls back on command error.

  **Segmented message log.** Every `messageLog.ts` formatter now returns a `LogEntry { text, segments }` (segment kinds `plain`/`player`/`card`/`number`) so the UI can style tokens individually, and `classifyLogTone` buckets lines into `phase`/`turn`/`system`/`action` for color-coding. Log wording is rewritten to Cockatrice-desktop parity (move lines with from-clauses and per-zone phrasing, "turns … face-down", counter totals as "now", coin-flip wording for 2-sided dice, P/T changes reported "from OLD to NEW", possessive arrow lines, translated counter names). New formatters: `formatCardsRevealed`, `formatCardPeeked`, `formatCardUndoneDraw`. `gameMessageAppended` accepts `string | LogEntry`.

  **Reveal / zone-view plumbing.** A new `cardsRevealed` listener detects Servatrice auto-top-reveals (suppressing chat spam and the dialog, tracking a persistent `topRevealedCard` per zone), logs peeks per card, and dispatches a new `incomingReveal` state slot (+ `getIncomingReveal` selector) when another player reveals cards to you. Reversed (bottom-N) library views now index correctly (`zoneViewRevealed` carries `isReversed`; reveal ids offset by `cardCount − N`), hidden bottom-view drags reorder within the snapshot, and a cross-zone move into a viewed zone inserts into it (`zoneViewCardInserted`). `PlayerEntry` gains `drawSeq` / `lastDrawCount` (draw beacon), with a `drawBeaconBumped` action.

  **New server selectors** for the revamped UI: `getPrivateMessagesForUser` (conversations keyed by the other user's name — backs private chats), `getIsUserAdmin`, `getBanHistoryByUser`, `getWarnHistoryByUser`, `getAdminNotesByUser`.

  **Fixes.**

  - Bulk untap-all now skips cards flagged "doesn't untap", matching the server's rule.
  - Orphan arrows no longer block new arrows after a cross-player move (arrow sweep now also runs on same-zone cross-player moves).
  - Moving a card to the stack keeps its annotation (`resetCardState` gains a keep-annotations carve-out); all other non-table zones still clear it.
  - A stale top-card face no longer lingers on a pile after a draw, a move from the top, or a shuffle.
  - An opponent's undo-draw is now logged for observers (`cardMoved` carries `isUndoDraw`, detected from the event context) instead of being swallowed by the hidden-card early return.

  Note: `zoneViewRevealed` (action payload and `GameResponseImpl` bridge method) gains a required `isReversed` argument, and `cardMoved` an optional `isUndoDraw`.

## 4.3.0

### Minor Changes

- 1aa18d0: Move the canonical zone-name wire constants to sockatrice.

  `ZoneName` and `ZoneNameValue` were defined here and re-exported via the `Enriched`
  namespace, but the zone wire strings are a Cockatrice protocol concern, so they now
  live in `@cockatrice/sockatrice`. `Enriched.ZoneName` and `Enriched.ZoneNameValue` are
  no longer exported — import `ZoneName` / `ZoneNameValue` from `@cockatrice/sockatrice`
  instead (no convenience alias is kept). All internal datatrice references
  (listeners, reducers, selectors, message log) were repointed; the `Enriched`
  namespace is otherwise unchanged.

## 4.2.4

### Patch Changes

- b2a9b58: Close four behavior gaps in the game reducer layer found while reviewing the
  opponent-mulligan fix.

  - A shuffle now clears the shuffled zone's known-card tracking (order/byId) and any
    open "View library" snapshot, preserving cardCount. Servatrice reveals real card ids
    to the owner when cards move from the hand (a PrivateZone) into the library (a
    HiddenZone), so the client tracked them and rendered a face-up known card on top of
    the library after a mulligan; Event_Shuffle is the only post-shuffle signal, so the
    client must drop those now-randomized positions on it.
  - getSeatedPlayers is memoized so an unchanged seating returns the prior array by
    reference, sparing board/reveal consumers a re-render on every unrelated mutation.
  - activePlayerSet no longer logs a turn change before the game has started, matching the
    existing activePhaseSet guard.
  - A full gameStateChanged resync (e.g. a spectator joining) now carries an open "View
    library" snapshot (revealedCards) forward per zone, the same way it preserves userInfo,
    instead of dropping it.

- b2a9b58: Keep an opponent's hand and library counts in sync through a mulligan.

  When an opponent mulligans, Servatrice returns their whole hand to the library and
  redraws (N x `Event_MoveCard` hand-to-library, then `Event_Shuffle`, then
  `Event_DrawCards`). For an observer the hand and library are hidden zones, so each
  hand-to-library `Event_MoveCard` carries `card_id = -1` with an unresolvable position.
  The `cardMoved` listener previously early-returned on any move it couldn't tie to a
  known card, so those transfers never adjusted the zone totals -- the subsequent draw
  then inflated the hand and shrank the library (a same-size mulligan left the hand at
  double size and the library short by a full hand).

  The listener now performs a count-only transfer for genuinely hidden cross-zone moves,
  decrementing the source zone's `cardCount` and incrementing the target's (reusing the
  existing `zoneCardCountAdjusted` primitive). The fix is general: it also corrects any
  other hidden opponent move, such as a discard from hand or a hand to top-of-library
  move. The local player's own mulligan was unaffected because their cards carry real ids.

## 4.2.3

### Patch Changes

- e0a1d55: Track server seat/join order in the games slice.

  `GameEntry` gains a `seatOrder: number[]` maintained by the reducers (`gameJoined` inits it,
  `playerJoined` appends, `playerLeft` removes, `gamePlayersReplaced` accepts an optional `order`),
  populated from the server's ordered `playerList` in the full-sync listener. A new pure helper
  `games.seatedPlayersOf(game)` and selector `games.Selectors.getSeatedPlayers(state, gameId)` return
  the active (non-spectator, non-conceded) players in that seat order — the single authority consumed
  by the board layout and the reveal-target list, replacing per-consumer numeric-key ordering.

- 7e02622: Harden the game store against the Immer / protobuf-es hazard and optimize game-board rendering.

  - **Store (datatrice):** reducers across the games/rooms/server slices now clone-and-reassign protobuf-es messages instead of mutating them in place. Immer can't draft proto2 messages, so in-place writes (`counterSet`, `adjustMod`, `replayModifyMatch`, `playerPropertiesUpdated`, and the room/game list merges) went untracked, and several spreads dropped unset proto2 fields. Adds a `cloneWith` helper and a `dequal` dependency.
  - **Attachment selector:** `getAttachmentsByParent` returns a stable reference when the attachment graph is unchanged (reselect `lruMemoize` + `dequal`), so a single card mutation no longer rebuilds-and-re-renders the whole battlefield.
  - **Render (webatrice):** battlefield row/column card arrays are reference-stabilized, and `Battlefield`/`HandZone`/`PlayerList`/`PlayerInfoPanel` are memoized, so tapping one creature re-renders only that card's subtree instead of the entire board and sidebar.

## 4.2.2

### Patch Changes

- 32a61bc: Reset a card's battlefield-only state when it leaves the battlefield.

  Webatrice previously preserved a card's `tapped` status (and other battlefield-only
  attributes) when it moved zones, so a tapped creature stayed "tapped" in the graveyard
  or hand. `Event_MoveCard` carries none of these fields and Servatrice emits no
  per-attribute reset event, so — exactly as Cockatrice's desktop client does via
  `CardItem::resetState()` — the client now wipes the transient state on a
  `TABLE → non-TABLE` move.

  A new `resetCardState()` helper clears `tapped`, `attacking`, `doesntUntap`, `pt`,
  `color`, `annotation`, and `counterList` (previously only `counterList` was cleared).
  Moves within the battlefield and between non-table zones are unaffected.

## 4.2.1

### Patch Changes

- d382725: Make zone-view popups (graveyard / exile / library) full drag participants and
  route zone moves to the card's owner, matching Servatrice.

  Cards in a popup are now draggable — out to the battlefield, into another open
  popup, or reordered in place — and a popup is itself a drop target, so cards can
  be dragged into it. Moves into a non-table zone (graveyard, hand, exile, library)
  now target the card's owner tree rather than the acting player: a controlled
  opponent card sent to a non-table zone lands in the owner's zone, never a third
  party's, mirroring Servatrice's move rules (`server_abstract_player.cpp`). TABLE
  keeps cross-player targeting so giving a card to an opponent (a control-change)
  still works.

  The open "View library" popup now stays in sync with the deck: when a card
  leaves it the snapshot is pruned and re-indexed, and dragging within the popup
  reorders the library — both mirroring Cockatrice's live `ZoneViewZone`.

  Drag collision detection now respects the popup's stacking: because a zone-view
  popup floats above the board, a card dropped onto it routes into the popup's zone
  (rather than the board droppable underneath), and a card dropped on visible board
  lands there even when a popup overlaps elsewhere on screen.

## 4.2.0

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

## 4.1.3

### Patch Changes

- c19c819: Hand and stack zones now support drag-and-drop reordering. Dragging a card within your hand or side-pile sends a same-zone `Command_MoveCard` with the target index, and a bright pale-yellow insertion bar lights up in the gap where the card will land — on the after-edge of the hovered slot when moving forward, on the before-edge when moving back. A new `cardMovedInSameZone` reducer handles the intra-zone splice without going through the cross-zone path, so no arrow sweep or attachment reparent fires on a simple reorder.

  Under the hood, `useGameDnd.handleDragEnd` is split into a `classifyDrop` dispatcher plus small `resolveTableGridX` / `sendMoveCard` helpers. The DndContext also gets a custom `collisionDetection` that prefers reorder-slot droppables over their enclosing zone — without it, a 64×88 stack slot loses dnd-kit's default IoU tiebreaker against the wider stack column whenever the 146×204 drag overlay is in flight, which is why stack reorders silently failed before this change.

## 4.1.2

### Patch Changes

- fa879b2: Untap-all now matches Cockatrice's wire protocol. Pressing F5 or double-clicking the Untap phase sends a single bulk `Command_SetCardAttr` with `card_id = -1` instead of one command per tapped card, so peers see every card untap in one frame and the chat log shows a single "untaps their permanents" line instead of N per-card lines. The inbound listener detects the bulk variant via `isFieldSet` (Servatrice omits `card_id` on the broadcast event for bulk operations) and applies the attribute to every card in the named zone in one reducer pass via a new `cardFieldsUpdatedBulk` action, so the local Webatrice UI now refreshes immediately on bulk untap without requiring a page reload.

## 4.1.1

### Patch Changes

- 6c8484f: Arrows can now be drawn from a card to a player. The player info panel header acts as the drop/click target during a right-click-drag or pending arrow click; the rendered line anchors to the life counter. Several supporting fixes were needed to make the round-trip work:

  - proto2 field presence: `Command_CreateArrow` now omits `targetZone`/`targetCardId` for player targets so Servatrice routes the command via `has_target_zone()`/`has_target_card_id()` (omitting → player) rather than treating the empty defaults as a card lookup.
  - Live `arrowCreated` reducer assigns the raw `ServerInfo_Arrow` proto into the store instead of `{ ...arrowInfo }`. Spreading a bufbuild proto2 message drops unset optional fields entirely, which caused live player-targeted arrows to land in state without `targetZone`/`targetCardId` and silently fail to render until the next game-state refresh.
  - The cardMoved arrow-cleanup sweep now only runs on actual cross-zone moves, so repositioning a card within the battlefield no longer locally deletes its attached arrows.

## 4.1.0

### Minor Changes

- 73513b3: Removed the `Data` re-export namespace. Import protobuf types directly from `@cockatrice/sockatrice/generated`.

## 4.0.0

### Major Changes

- **Monorepo unification.** Datatrice is now developed alongside Sockatrice and Webatrice in the [Webatrice monorepo](https://github.com/Cockatrice/Webatrice) at `packages/datatrice/`. Datatrice and Sockatrice share a major version from this release forward; subsequent releases cascade per [Changesets](../../.changeset/README.md) (`updateInternalDependencies: minor`).
- **Distribution moved to GitHub Packages.** Published under the `@cockatrice` scope at `https://npm.pkg.github.com`. The previous frozen-tarball-on-GitHub-Releases flow is discontinued. Consumers configure their `.npmrc` with `@cockatrice:registry=https://npm.pkg.github.com` and authenticate with a PAT that has `read:packages`.
- **Peer dependency on Sockatrice tightened.** `peerDependencies["@cockatrice/sockatrice"]` is now `^4.0.0` (was `*`). The wildcard accepted any Sockatrice version on the most tightly-coupled boundary in the stack (the `*ResponseImpl` classes bind directly to `IWebClientResponse` and protobuf types); the new range expresses real compatibility and is install-enforced.

### Notes

- The store slices (`server`, `rooms`, `games`), the React glue (`DatatriceProvider`, `WebClientProvider`, `useWebClient`), `attachResponseHandlers`, and the `Enriched.*` / `App.*` / `Data` namespaces are unchanged. The major bump reflects the distribution, peer-range, and monorepo unification.

### Updated dependencies

- Bumped peer `@cockatrice/sockatrice` to `^4.0.0`.
