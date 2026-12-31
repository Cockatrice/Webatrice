---
applyTo: "packages/webatrice/**"
---

# Webatrice instructions

Webatrice is a **browser port of the desktop Cockatrice MTG client**. It connects to the same Servatrice server as desktop over a WebSocket. The websocket layer (transport, command/response correlation, protobuf bindings) lives in the `@cockatrice/sockatrice` workspace package at [packages/sockatrice/](../../packages/sockatrice/), which Webatrice consumes as `@cockatrice/sockatrice`, `@cockatrice/sockatrice/types`, and `@cockatrice/sockatrice/generated`.

`// @critical` source comments guard cross-file invariants — sections in this file are the anchor targets for `See …#anchor` references in code. For stack, scripts, and getting-started, see [README.md](../../README.md). Scoped instruction files load alongside this one when their `applyTo` pattern matches: [webatrice-store.instructions.md](webatrice-store.instructions.md) for `packages/webatrice/src/store/`, [webatrice-game.instructions.md](webatrice-game.instructions.md) for `packages/webatrice/src/features/game/`, [webatrice-testing.instructions.md](webatrice-testing.instructions.md) for spec files and test scaffolding.

## Desktop parity mandate

This is a **hard baseline**, not a tie-breaker. Every behavior difference from desktop is a defect unless explicitly scoped out for the current milestone.

UI ↔ websocket parity is the sharpest edge of the rule. Command shapes, field defaults, response/event handling, and the resulting state transitions must mirror desktop — a desktop player and a webclient player in the same Servatrice room must see consistent game state.

**Desktop is the spec.** Read the matching [Cockatrice desktop source](https://github.com/Cockatrice/Cockatrice) before proposing any UX or WebSocket interaction decision that isn't obvious from the web client code. The [submodule](../../.gitmodules) checkout created by `npm install` includes only `libcockatrice_protocol/`.

**Divergence protocol:**

1. If desktop behavior is expensive to replicate, propose a scope reduction explicitly and get agreement before coding. Record deferred gaps in the current milestone plan as "parity gap — deferred to <milestone>".
2. Phase-end reviews treat parity findings as blockers by default.
3. Categorically valid reasons to diverge without sign-off: a browser security constraint (no raw TCP), an input-model difference (touch vs. mouse), or an accessibility requirement desktop doesn't meet.

## Cross-browser parity

Default to the universal browser-API subset. Don't branch per-engine, even when one has a nicer API. Concrete: `LocalOracleImportService` deliberately avoids `FileSystemHandle` (Chromium-only) so Firefox and Safari users get the same experience — every import is a fresh user-pick.

## Architecture

### Protocol layer

Use flat imports in app code. Keep the wire, store and browser types distinct.

- **Wire types.** Import generated messages and schemas such as `ServerInfo_Game` and `ServerInfo_CardSchema` from `@cockatrice/sockatrice/generated`. Import `ZoneName` from [`@cockatrice/sockatrice`](../../packages/sockatrice/src/index.ts).
- **Store types.** Use `Room`, `GameEntry`, `PlayerEntry`, `ZoneEntry`, `GameMessage`, `Message`, `GametypeMap`, `Phase` and `SortDirection` from [`@cockatrice/datatrice`](../../packages/datatrice/src/types/index.ts).
- **App types.** Use `RouteEnum`, `Setting`, `Host` and `ArrowColor` from [`@app/types`](../../packages/webatrice/src/types/index.ts).

For transport contracts such as `StatusEnum`, `GameEventMeta`, `IWebClientResponse` and `WebClientConfig`, use the [`WebsocketTypes` namespace](../../packages/sockatrice/src/types/namespace.ts) from `@cockatrice/sockatrice/types`.

### Layer boundaries

See [eslint.boundaries.mjs](../../packages/webatrice/eslint.boundaries.mjs) for the allowed imports.

- `feature-widgets/` — multi-file capabilities composed by ≥2 features (known-hosts, shortcuts, card-import). Pull from root layers; never from features or other widgets.
- `feature-wrappers/` — shared page layout and staff tool guards. Wrappers can compose feature widgets and features can use wrappers. Module-level feature caches register cleanup with `onSessionEnd` in `services/session`; `AppShell` hosts `SessionScope`, which runs cleanup when the session epoch changes.
- `features/` — each `src/features/<name>` folder is a separate boundary. Features can use root layers, wrappers and widgets. Never import one feature from another. Move shared capabilities to a root owner such as `services/cards` or `services/decks`.
- **Shortcut focus guards** (`feature-widgets/shortcuts/focusGuards.ts`): the provider's window listener ignores Tab / Shift+Tab when focus is inside `[role=dialog]`, `[role=menu]`, `[aria-modal]` or on a form control, button or any other tab stop (`[tabindex]` ≥ 0: spin buttons, the game log, the sidebar resizer), but not on the board (`[data-game-board]`) or a card (`[data-card-id]`), whatever role dnd-kit gives it. It fires only GLOBAL registrations while an `aria-modal="true"` element is mounted (Escape reaches the modal). This is the sanctioned accessibility divergence from desktop's Tab = Next Phase; keep every custom modal marked `aria-modal="true"` and every floating panel `role="dialog"`.
- **Recording a shortcut** (`useSequenceCapture`): the editor records one key combination, then gives the keyboard back so a player can reach Remove, Add another combination and Save. While it records it takes every key before the dialog does, so Tab, Shift+Tab and Enter can be recorded, unless a notice covers the editor. Escape always closes without saving. A recorded key does nothing more until it is released, so holding it can't move focus or press Save. An action without a binding records at once. Any other opens on its current bindings, defaults included.
- **The board's Tab rule.** Precedence: inside a dialog, menu or modal, Tab moves focus; then on the board itself or a card (each seat zone's cards are a listbox with one roving tab stop, `useCardFocus`), Tab is Next Phase and Shift+Tab Next Phase Action, as on desktop; on any other tab stop (piles, life, mana, the log, controls) Tab moves focus. On a card the arrow keys move between cards and select (Shift extends the range; Ctrl moves focus alone and Space marks or unmarks the focused card, for a selection with gaps; Ctrl+Space stays Next Phase), and **F6 / Shift+F6 leave the zone** for the next or previous tab stop, which is how a keyboard user gets off the board. They also leave the battlefield itself, and work when focus is lost, counting from the player's own battlefield (`useBoardFocus`). Keep both halves: a card that keeps normal Tab loses desktop's binding, and a zone without F6 traps focus.
- **Focus when the board appears.** `RouteFocus` leaves games and replays to the board, and `useBoardFocus` puts a player whose focus would be lost on their own battlefield: when the game starts, or a running game opens, reopens or is restored. Spectators, judges without a seat and replays get the seat drawn nearest them. It does the same when the element that had focus is removed and nothing takes over (`useFocusHome`): a battlefield whose player concedes or leaves, or a dialog that was open as the game appeared. The lobby uses the same rule with `main`. It waits for a closing dialog to return focus itself, never takes focus from a dialog, menu, chat window or control, ignores a click on an empty part of the page, and sends nothing. The lobby's chat is replaced by the board's in the same commit, so `useChatHandover` moves the unsent message, focus and caret across in a layout effect. An effect that runs later would let a key press reach the shortcuts.
- **The board's keyboard move.** Every move a drag can make has a keyboard path: **M** on a focused card (a seat zone, a card view, or a lent card, where Enter and Space do it too) opens `MoveCardsDialog` for that card, or the selection it is in. It offers what a drop accepts (`moveDestinations`: every player's battlefield, the owner's hand, stack, library, graveyard and exile; a lent card only the borrower's battlefield, every battlefield for a judge) and a position: a battlefield row (named by what desktop plays there) and column, a hand or stack index, a library position from the top. Columns come from the grid each battlefield publishes (`BattlefieldGeometryContext`), and the hand order from the store, as the strip shows it. `moveTarget` turns the choice into the `SeatDropTarget` the drop zone would resolve, and `useGameDnd.moveSeatCards` sends it through `planSeatMove` and the same commands as the drop, judge and lender rules included; a multi-card hand or library reorder is planned card by card against Servatrice's sequential insert (`planHandReorder`, `planPositionalReorder`). The dialog layers above the card views (`layerClassName`). One rule: a keyboard move sends exactly the commands the equivalent pointer move sends, so keep new drop rules in `planSeatMove` and never add parallel math in the dialog; desktop has no keyboard move, so its drag is the reference.
- Shortcuts persistence lives in the feature layer (not a store listener) because boundaries forbid `store/* → hooks/*`. Anything that needs to bridge persistence into Redux belongs in a feature hook.

### UI → server layering invariant

1. Get the Sockatrice client with `useWebClient()` from `@cockatrice/datatrice/react` and call `client.request.<scope>.<method>(…)`. Board components use the [game command hooks](../../packages/webatrice/src/features/game/components/ui/GameBoardCell/). [ESLint](../../packages/webatrice/eslint.config.mjs) forbids UI code from importing the `WebClient` class at runtime. Type-only imports are fine.
2. Route inbound updates to shared state through Datatrice’s response handlers. They dispatch Redux actions for Sockatrice replies and events. UI code can also dispatch local actions, such as dismissing a room error. See the [room join example](../../architecture/README.md#joining-a-room).

**Leaving a game.** [useLeaveGame](../../packages/webatrice/src/hooks/useLeaveGame.ts) dispatches `gameLeft` locally when sending the command. Servatrice removes the leaver from the broadcast list before sending `Event_Leave`. Waiting for that event would leave the tab on `/game/:gameId`.

### Public API

[`attachResponseHandlers(store)`](../../packages/datatrice/src/api/attachResponseHandlers.ts) from `@cockatrice/datatrice` builds `IWebClientResponse` with one `*ResponseImpl` for each scope (session, room, game, admin, moderator and developer). [WebClientProvider](../../packages/datatrice/src/react/WebClientProvider.tsx) passes these handlers to the Sockatrice `WebClient` constructor. Webatrice supplies [CLIENT_CONFIG](../../packages/webatrice/src/clientConfig.ts) and [CLIENT_OPTIONS](../../packages/webatrice/src/clientOptions.ts). **Never construct a client in UI code or at module load.**

### State (`src/store/`)

Datatrice owns `server`, `rooms` and `games`. Import the namespaces from `@cockatrice/datatrice` and use `server.Selectors.X`, `rooms.Actions.Y` or `games.Types.Z`. Webatrice supplies `action` and `shortcuts` as extensions to `DatatriceProvider`. Use [`@app/store`](../../packages/webatrice/src/store/index.ts) for the typed hooks `useAppSelector` and `useAppDispatch` and the `RootState` and `AppDispatch` types. See the [store guide](webatrice-store.instructions.md).

### Local persistence

Dexie (IndexedDB) holds cards, sets, tokens, known hosts, settings and the local replay library; separate from Redux (persists across reloads). The library (schema v5, additive) is two tables: `replays` (`++id, parentId` — folder and replay entries, a tree under `REPLAY_LIBRARY_ROOT`) and `replayData` (`id` — the `.cor` bytes, kept apart so folder listings never load them); go through `ReplayFileDTO`. Stubbed globally in [src/setupTests.ts](../../packages/webatrice/src/setupTests.ts) so unit specs never hit a real IndexedDB.

**Schema migrations can't change a primary key in place.** Dexie throws "Not yet support for changing primary key" — drop the affected tables and recreate under the new key, accepting a clean re-import. The v1→v2→v3 migration of `cards`/`sets` to the XSD v4 shape is the worked example. Dexie tables that use `mapToClass(DTO)` (HostDTO, SettingDTO, …) return DTO instances — not plain interface shapes. Widen call-site types to the DTO when callbacks need `.save()` or instance methods.

**Saved logins.** Use [useKnownHosts](../../packages/webatrice/src/feature-widgets/known-hosts/useKnownHosts.ts) for host writes. Selection, server probes and login completions share the same rows. Read them inside the Dexie transaction and pass the submitted host snapshot back on a completion so a late result cannot undo an edit or a password reset. Changing the WebSocket host or port clears that row’s credentials and server capability. Renaming a host or editing its desktop port keeps the saved login. After a successful password change or reset, forget all copies for the submitted server and account, keeping other accounts and the global Auto Connect preference intact. Compare effective WebSocket URLs with Sockatrice’s `buildWebSocketUrl` because a proxy path overrides the port field. If storage fails, warn the user, hide the stale login in this tab and retry removal on the next host write.

A server probe can turn off saving. It cannot grant permission to send a password directly in place of a saved verifier. Keep the verifier on same-account attempts until an explicit, single-use choice. Unticking Save password allows a legacy hash retry only. Direct password submission requires its own checkbox. Keep password reset requests bound to their submitted server and account. Sockatrice reports a disconnect before it reports reset success.

Boot and manual sign-in must capture the submitted host and account. Sockatrice dispatches `CONNECTION_ATTEMPTED` synchronously during `login()`. Arm the pending save after that call and abandon it on the next real connection, even to the same address. Verify the socket target again at sign-in success. A background probe can report `connectUnreachable` independently of the command socket. It must not cancel an active sign-in or reset. Activation opens a new connection, so withhold the typed password for accounts with a saved verifier and ask the user to sign in once activated.

### Replay playback

A replay is played into a **local game** in the Datatrice games slice, never a server game:

- **Negative game id.** `openReplay` gives each opened replay its own id below `-1000`, so it can never collide with a Servatrice game id. The entry is flagged `replay: true`, is left out of `getActiveGameIds`/`getActiveGames` (no game tab, no leave command) and survives `clearStore`/disconnects.
- **Through the response layer.** The replay game is created, rewound and removed with `WebClient.loadReplayGame` / `unloadReplayGame`, and recorded containers go through `WebClient.replayGameEventContainer`; Datatrice's `GameResponseImpl` dispatches, so replays need no exception to the [layering invariant](#ui--server-layering-invariant).
- **Lifetime.** An opened replay (`services/replay/openedReplays.ts`) owns its `ReplayEngine` and local game until `closeReplay` — the replay tab's close button or "Close replay". Leaving the replay view keeps it playing, like a desktop replay tab; a reload drops it (in memory only).
- **Read-only board.** `GameReplay` renders the regular board inside `GameReadOnlyProvider` ([GameReadOnlyContext.tsx](../../packages/webatrice/src/features/game/components/ui/GameReadOnlyContext.tsx)): the board swallows input, the sidebar and chat drop their live-game controls, and `useGameAffordances` turns every affordance off, so nothing on a replay can send a game command or an optimistic update.

### UI

Route-level UI lives in `src/features/<slice>/`. A feature can provide several routes. Page chrome (Layout, TopBar and its data-driven user menu, `userMenuEntries.ts`) in `src/feature-wrappers/layout/`. Root orchestration at [src/AppShell.tsx](../../packages/webatrice/src/AppShell.tsx) with route registration in [src/AppShellRoutes.tsx](../../packages/webatrice/src/AppShellRoutes.tsx). Datatrice's `WebClientContext` is consumed directly from `@cockatrice/datatrice/react` so integration tests and per-test `renderHook` wrappers can inject a pre-built `WebClient`. i18n via `react-i18next` + ICU (Transifex).

### Controls and dialogs

We use our own controls and [no component library](../../architecture/dependencies.md#our-own-controls). Look in [`src/components/`](../../packages/webatrice/src/components/) before writing one, and add to it when a second place needs the same thing.

- **Buttons and fields.** `Button`, `IconButton`, `TextInput`, `Checkbox`, `Toggle` and `Segmented` are in [`ds`](../../packages/webatrice/src/components/ds/ds.tsx). `InputField` shows its own error, and `SelectField` is a native list. Code in `src/dialogs/` can't import components, so it styles a plain button with `buttonClass` from `@app/utils`.
- **Asking or telling.** Use `ConfirmDialog`, `PromptDialog` or `AlertDialog` from [`@app/dialogs`](../../packages/webatrice/src/dialogs/). In `ConfirmDialog` only, set `cancelDefault` to start on Cancel instead of the confirm button, and `destructive` for a red button.
- **Unsaved edits.** A form that would lose them renders [`UnsavedChangesPrompt`](../../packages/webatrice/src/feature-widgets/card-import/UnsavedChangesPrompt.tsx), and whatever closes or replaces it goes through `askBeforeLeaving` ([leaveGuard](../../packages/webatrice/src/services/leaveGuard.ts)). A form that closes itself after a save goes through `leaveAfterSaving`, for changes made while it saved. `ManageSets` is the worked example. A notification that opens another page asks too. A page change the server causes, such as a disconnect, doesn't.
- **Any other dialog.** Use [`DialogShell`](../../packages/webatrice/src/dialogs/DialogShell/DialogShell.tsx), with its buttons in `footer`. It handles focus, Escape, outside clicks, stacking and long content. Mark the first field with `data-autofocus`. [Roll Dice](../../packages/webatrice/src/features/game/dialogs/RollDieDialog/RollDieDialog.tsx) is the worked example.
- **A window beside the page.** A floating panel that isn't modal calls `useDialogFocus` itself with `modal: false`. If someone else's action opens it, also set `moveFocusIn: false`, so it never takes focus.
- **News behind a dialog.** An open dialog makes everything except the toasts inert, so screen readers miss what appears behind it. If the page already shows what you pass to `useNotify`, set `onScreen`: it then stays quiet, or is only read out while a dialog is open. For a problem the player should act on, wrap the page in `DialogNoticeContext`, and its dialogs show it too. `DeckEditor` does this for failed saves.
- **Colors.** Use the Tailwind names from [theme.css](../../packages/webatrice/src/styles/theme.css), such as `bg-bg-surface` and `text-danger`, so every theme works.
- **Tailwind 4.** The theme, our variants and the few Tailwind 3 defaults we keep are all in `theme.css`. Three things differ from a stock setup:
  - Nothing is in a cascade layer, because `reset.css` and the component stylesheets have none and would beat every layered utility.
  - `text-*` sizes and their line heights follow `--fs-scale`, including `text-[12px]`.
  - After `outline-hidden`, a focus ring needs `outline-solid` as well as `outline-2`. Add `outline-solid` to every ring so it works on any control.

### Popups

Use [`Menu`](../../packages/webatrice/src/components/Menu/) for commands, and [`AnchoredPopover`](../../packages/webatrice/src/components/AnchoredPopover/) for a panel or list tied to a control. `FlagPicker` is the worked example of a list. A hover preview (`CardCallout`) never takes focus or the pointer, so it only needs the positioning. All three take their position from `placement.ts`; don't write new positioning math. Three rules keep them working inside dialogs:

- **Join the dialog's layer.** An open dialog makes the rest of the page inert, so a popup portalled to `body` can't take focus or clicks. `popupLayer` finds the right parent.
- **Close one layer at a time.** Escape or a press outside closes the popup and leaves the dialog open.
- **A panel takes focus, a list doesn't.** Give a panel a `label`: it becomes a `role="dialog"`, and focus moves in and returns, to the panel itself if it has no controls. For a list, omit it, keep focus on the field and point `aria-activedescendant` at the active option (`useListboxCombobox`). Pass the hook's `showActive` to `onResize`, or a smaller window can hide the option Enter would choose.

### Tabs

Use [`Tabs`](../../packages/webatrice/src/components/Tabs/) with `tabsId`, and give the panel its ids from `tabIds`. Set `manual` when leaving a tab discards what the player typed there. Arrow keys then only move focus, and Enter opens the tab.

### Virtualized lists

Large live collections (a busy server's thousands of games/users) render through `VirtualList` / `VirtualRows` ([src/components/VirtualList/](../../packages/webatrice/src/components/VirtualList/)), which wrap `react-window`. Rows are built lazily for the visible window only, so each delta frame costs O(viewport) instead of O(collection) — prefer this over prebuilding an `items: ReactNode[]` array (itself O(N)) for large live collections. Two hard rules:

- **Pass a referentially stable `renderRow`** (a module-level function or a `useCallback` whose deps are only what changes a row's drawing) so `react-window`'s row memoization holds across parent re-renders. Handing it a fresh closure each render defeats the memoization.
- **Key rows by stable domain identity, not slot index.** `react-window` recycles row slots by index; keying by index lets an open action menu (e.g. `UserDisplay`) silently rebind to whoever slides into that slot when the roster reshuffles. Keying by e.g. `user.name` remounts the row instead, tearing the menu down cleanly. Variable-height rows (chat) can't use fixed-height virtualization — memoize rows instead and keep every entry reachable in scrollback.

### Forms (react-hook-form + Zod)

All forms use `useForm` + `zodResolver` + `<Controller>`. Patterns enforced across the forms surface:

- **Defaults are explicit per field** (`defaultValues: { foo: '' }`). RHF treats `undefined` as uncontrolled and warns on text inputs.
- **Conditional schemas**: when a field's requirement flips at runtime (e.g. server demanded MFA), rebuild the resolver via `useMemo(() => buildXSchema(t, flag), [t, flag])`. The resolver is reattached when the memo re-runs.
- **Server-driven errors** mirror onto the form via `setError(field, { type: 'server', message })` in a `useEffect` keyed on the `*Error` selector. `Controller`'s `fieldState.error` picks it up like a Zod error.
- **Persisted-vs-form preference writes**: form-state writes (`setValue`) must never leak into Dexie. Persistence happens only on the native `onChange` of a controlled checkbox, never inside a watch effect or a parent `setValue` chain. The exception (LoginForm clearing `autoConnect` when switching to a proven-naked server) requires the `supportsHashedPassword === false` test result; `undefined` means "not yet known" and must leave the persisted preference alone.

## Hooks and effects

- **`useReduxEffect`** synchronously inspects current `state.action` on mount so an action dispatched between render and effect-commit is still observed — this is what lets `<Server />` catch a `JOIN_ROOM` fired during a route transition.
- **Auto-login runs at most once per page session.** [BootSession](../../packages/webatrice/src/BootSession.tsx) and [useAutoLogin](../../packages/webatrice/src/features/login/useAutoLogin.ts) share [autoLoginGate](../../packages/webatrice/src/services/session/autoLoginGate.ts). Both check `hasChecked` before starting. A check with Auto Connect turned off also sets the flag. Logout and later preference edits must never start a new attempt. Use the one-shot `getSettings()` read and reset the exported gate in tests.

## Build pipeline

The root `prepare` script and the app’s `predev` and `prebuild` scripts run [prebuild.js](../../packages/webatrice/prebuild.js). It writes the current Git commit SHA to `public/version.txt` (ignored by Git) and merges `src/**/*.i18n.json` into `src/i18n-default.json` (committed). The build fails if two translation files use the same top-level key, even when the first value is empty. [Vite](../../packages/webatrice/vite.config.mts) defines the package version and the last commit and its date. [Country flags](../../packages/webatrice/src/images/countries/_Countries.ts) are SVG imports from `flag-icons`. See [Generated files](../../README.md#generated-files) and [build and automation](../../architecture/automation.md).

## i18n

`src/i18n-default.json` is generated. **Never edit it directly.** Edit the co-located `*.i18n.json` files and run `npm run -w @cockatrice/webatrice translate` from the repository root to regenerate the catalog. Namespace your keys to avoid collisions at build time.

**Errors.** The checker doesn't see English inside a thrown `Error`. Don't show its `message` as the whole explanation. Show a translated text and log the error, as `toCardDataError` does. If a cause needs its own text, give the error a class or a field for it and pick the key from a constant map named `*_KEYS`, such as `OVERVIEW_MESSAGE_KEYS`. The checker then verifies every key without a new entry in `i18n-baseline.json`.

The language picker and Settings mark a language "Partly in English" while its shipped file lacks any text in the catalog, and "Includes AI translations" while it has any from `ai-translations`. [incomplete-languages.mjs](../../packages/webatrice/scripts/incomplete-languages.mjs) and [shipped-locales.mjs](../../packages/webatrice/scripts/shipped-locales.mjs) work this out when Vite starts, so there is no list to update. Restart the dev server to see a change.

**Desktop's translations.** The build and dev server fill the gaps in each `public/locales` file with [desktop Cockatrice's translations](../../packages/webatrice/desktop-translations/) of the same English ([shipped-locales.mjs](../../packages/webatrice/scripts/shipped-locales.mjs)). Our own Transifex translations always win. A desktop one stops being used as soon as our English for that key changes. The app requests each language file by a version made from its content (`__LOCALE_VERSIONS__`), and the service worker preloads those same URLs.

To pick up newer desktop translations or match new texts, run `node scripts/import-desktop-translations.mjs master` in `packages/webatrice`. Leave out `master` to reuse the commit recorded in `source.json`. The script lists each new match with its desktop context. The same English can mean something else there ("Host" is a server address), so check the short ones. Then read the changed lines in the language files, because some desktop translations are wrong even when the English matches. Add anything that doesn't fit to `rules.json` with a reason and run it again. Excluded texts stay in English. If you rename a key, rename it in `rules.json` too; a test names any rule that matches nothing. An import that fails changes no files. Never edit the language files by hand.

**AI translations.** Texts that neither Transifex nor desktop covers can come from [ai-translations](../../packages/webatrice/ai-translations/README.md). Its README says how they were made and how to add a batch. A later translation on Transifex or desktop replaces them without any edit there.

## Initialization order

Protobuf-ES maps proto `int64` / `uint64` fields to native `BigInt`. `BigInt.prototype` has no `toJSON`, so `JSON.stringify` throws on any state that contains one — which Redux DevTools, structured logging, and React error-boundary dumps all do. [src/polyfills.ts](../../packages/webatrice/src/polyfills.ts) installs a `BigInt.prototype.toJSON` that returns `this.toString()`, coercing to string on serialize.

Coercion is one-way: `JSON.parse` does not round-trip back to `BigInt`. Acceptable because in-memory state still holds real `BigInt`s; only serialized surfaces see the coerced form.

The polyfill must execute before any module creates the store, or the first devtools dump throws. Enforced by making `./polyfills` the first import in [src/boot.tsx](../../packages/webatrice/src/boot.tsx) and [src/setupTests.ts](../../packages/webatrice/src/setupTests.ts).

Before any of that, [public/preflight.js](../../packages/webatrice/public/preflight.js) runs as a classic script and checks that the browser can run the client (syntax, ES modules, BigInt, WebSocket, …). It also sets the theme, because the stylesheet is dark until something does and arrives before the app. The module entry [src/index.tsx](../../packages/webatrice/src/index.tsx) only reads its result and dynamic-imports `./boot` when nothing required is missing; otherwise the preflight renders the unsupported screen itself and the app bundle is never fetched. Keep `index.tsx` free of other static imports, and keep `preflight.js` ES5 (lint parses it as ES5).

## Shared store pattern

`createSharedStore` in [src/hooks/useSharedStore.ts](../../packages/webatrice/src/hooks/useSharedStore.ts) exposes two surfaces with different semantics:

- **`subscribe` / `getSnapshot` (via `useSharedStore`)** — reactive. Component re-renders on every store update. Use from inside render.
- **`whenReady()`** — one-shot. Resolves with the first loaded value, then never fires again. Use from code that must read the loaded value exactly once and must NOT re-run on later updates (startup orchestrators reading persisted preferences).

Subscribing in a startup orchestrator turns a later user action (ticking a preference) into a re-evaluation of startup logic, which is almost always wrong.

## Protocol quirks

Servatrice-side behavior the client has to accommodate:

- **System-injected user messages can omit the username.** Datatrice’s [normalizeUserMessage](../../packages/datatrice/src/common/normalizers.ts) leaves these messages unchanged when the rooms reducer adds them to chat.
- **Card images.** The [printing resolver](../../packages/webatrice/src/services/cardDatabase/cardImageUrls.ts) tries each printing’s `picurl` and configured templates before a final [Scryfall name lookup](../../packages/webatrice/src/services/scryfall/imageUrls.ts). The name helper strips a trailing `(Token)`. Reuse these URL builders so views can share cached images. [Deck search](../../packages/webatrice/src/features/decks/search.ts) builds its own autocomplete and search URLs and uses the shared request scheduler. [ESLint](../../packages/webatrice/eslint.config.mjs) limits imports of the raw Scryfall client to the card catalog, deck pricing and bracket sources. Route other card lookups through the catalog so they share caching and retries.
