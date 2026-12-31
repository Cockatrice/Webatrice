---
applyTo: "packages/webatrice/**/*.spec.ts,packages/webatrice/**/*.spec.tsx,packages/webatrice/src/__test-utils__/**,packages/webatrice/integration/**"
---

# Testing instructions

Applies in addition to [webatrice.instructions.md](webatrice.instructions.md) when writing or editing tests.

Vitest + Testing Library + jsdom. [src/setupTests.ts](../../packages/webatrice/src/setupTests.ts) registers jest-dom matchers and installs a global Dexie mock.

## Vitest configuration

- Unit specs run under [vite.config.mts](../../packages/webatrice/vite.config.mts) with `test.isolate: true`: every spec file gets a fresh module graph, but tests **within the same file share it**. `vi.clearAllMocks()` runs in the global `afterEach` and is safe.
- The unit pool is `vmForks` with a 1 GB V8 heap per worker. Source modules are fresh per file, but `node_modules` (React, Testing Library) load once per worker and are shared by every file it runs. Never leave async work running past a spec's end (await it, or mock what it waits on), and never assert on a call recorded at import time after the first test: copy `mock.calls` at module load instead. Workers are recycled between files at 600 MB to bound accumulation during coverage runs; a single file that exceeds the 1 GB cap needs investigation, not a higher limit.
- Integration specs run under [vitest.integration.config.mts](../../packages/webatrice/vitest.integration.config.mts) via `npm run test:integration` — slower; exercise the wired-up `WebClient` against fakes in [src/__test-utils__/](../../packages/webatrice/src/__test-utils__/).
- Run `node scripts/check.mjs` from the repository root before pushing. It lints and typechecks the affected workspaces and runs the specs that can reach your change, which takes about a minute for a typical edit. Commit first or not: it covers uncommitted and untracked files too. It ends by naming the browser journeys that fit your change.
- Run those journeys when you change sign-in, rooms, games, decks, replays or staff tools: `node scripts/journeys.mjs smoke` answers "can someone still sign in, join a room and play?", and `account`, `connection`, `rooms`, `game`, `decks`, `replays` and `moderation` cover one area each. They run existing specs in Chromium. Docker starts Servatrice on the first run and it stays up, so later runs only rebuild the app. Finish with `node scripts/journeys.mjs stop`. After a Servatrice or seed change, run `stop` first to clear the old database. `--server-running` skips the start when this repository's e2e stack already runs. Add each new browser spec to an area in [journeys.mjs](../../scripts/journeys.mjs).
- Leave the rest to CI, which runs every spec and all three browsers on each pull request. Don't repeat the full suites locally first. `npm run golden` still runs every lint, unit and integration check when you want that. [CI Success](../workflows/ci.yml) is the required GitHub check.

## Mocking footguns

- **Never add `vi.resetAllMocks()` to `setupTests.ts`.** It resets `vi.fn()` instances created inside `vi.mock(...)` factories at file load, breaking any spec that mocks something once (e.g. `store.dispatch`) and expects it to persist across tests in the file.
- **`vi.restoreAllMocks()` only restores `vi.spyOn` targets.** Bare `Object.defineProperty` writes (e.g. on `window.location`) and global reassignments (e.g. `globalThis.WebSocket = ...`) leak between tests in the same file. Use `withMockLocation` (and `withMockColorSchemeMedia` for `matchMedia('(prefers-color-scheme: dark)')`) from [src/__test-utils__/globalGuards.ts](../../packages/webatrice/src/__test-utils__/globalGuards.ts) for scoped overrides that clean up after themselves.

## Keeping specs fast

- Mounting `<Game />` costs more than anything a test then does with it. For a table of small outcomes, reuse one mounted board while the store is unchanged, as the shortcut batches in `Game.cardOps.characterization.spec.tsx` do. Assert each outcome with `expect.soft` and name the row.
- Never wait in real time for a timer. `vi.useFakeTimers().setTimerTickMode('nextTimerAsync')` jumps to the next timer, while `shouldAdvanceTime: true` waits for it. Testing Library's `waitFor` can't run on that clock, so use `vi.waitFor` there.

## Browser layout tests

[layout-tests/](../../packages/webatrice/layout-tests/) runs the real app on sample data without a server, and `layoutHarness.gameCommands` lists the game commands it would have sent. Use it for focus, keyboard and layout behaviour that jsdom can't show: `npm run -w @cockatrice/webatrice test:layout -- --project=chromium board-focus`. CI runs only the tests tagged `@smoke`, in Chromium.

## Shared scaffolding

[src/__test-utils__/](../../packages/webatrice/src/__test-utils__/) provides render helpers, a mock-client builder, and global guards. Prefer these over hand-rolling providers — the integration suite depends on injecting pre-built `WebClient` instances through them.

Importing `renderWithProviders` (including through the `__test-utils__` barrel) waits for the unit Dexie fixture's initial settings read. The pending-target provider subscribes even outside a game. For a loading-state test, call `settingsStore.reset()` before rendering and await the ready UI. If a test must never load settings, import individual helpers such as `__test-utils__/globalGuards` directly. Specs using real Dexie or a settings mock without a store control their own initial state.

Vitest runs a spec's `afterEach` before Testing Library's automatic cleanup. Call `cleanup()` before resetting stores with mounted subscribers. Use Testing Library's `waitFor` for async UI assertions and `act` for updates issued directly through callbacks or stores.

In unit specs, [setupTests.ts](../../packages/webatrice/src/setupTests.ts) registers an empty i18n instance. A component rendered without a provider then shows its explicit default values, or translation keys where it has none. Importing anything that registers its own instance, such as `renderWithProviders`, replaces that default for the whole spec file. To check real text, use `renderWithProviders` or wrap the component in `I18nextProvider`. The integration suite has no default instance.

Store slices have co-located `__mocks__/fixtures.ts` files exposing `make*` factories that build protobuf messages via `create(Schema, overrides)`. Reuse them instead of hand-rolling proto objects.

Only the `Game.cardOps.characterization`, `Game.menuMoves`, `Game.pileCardMenu`, and `Game.seatPrompts` specs import `./__test-utils__/mockGameNavigationAndDock` before `Game`. Keep navigation and chat mounted for keyboard and focus tests. Leave this mock out of global setup.

## Integration suite specifics

[integration/src/helpers/protobuf-builders.ts](../../packages/webatrice/integration/src/helpers/protobuf-builders.ts) emits real protobuf bytes — no `@bufbuild/protobuf` mocking — so the wire is byte-for-byte identical to what Servatrice would send. The full ProtobufService → event-registry → reducer pipeline runs as shipped code.

- Only `globalThis.WebSocket` is mocked. Everything downstream of it (ProtobufService, event registries, persistence, store, reducers) runs as real code — the whole point of the integration suite.
- `fake-indexeddb` polyfills `globalThis.indexedDB`. It **must** be imported before any module that opens a Dexie database (Dexie opens on first table access). Harmless for the websocket suite, which doesn't touch Dexie.
- Dexie is a real singleton, the database a real (fake-indexeddb) instance. State leaks between tests otherwise — reset via [integration/src/services/dexie/resetDexie.ts](../../packages/webatrice/integration/src/services/dexie/resetDexie.ts).
- The app integration suite ([integration/src/app/helpers.tsx](../../packages/webatrice/integration/src/app/helpers.tsx)) provides `WebClientContext` directly rather than wrapping in `<WebClientProvider>` (the shared setup already instantiates the WebClient singleton in `beforeEach`) and passes **`setup.ts`'s store** so assertions hit the same store the WebClient dispatches against.

## E2e server version

`npm run test:e2e` runs against the image pinned in the root `.env.e2e` (Servatrice 3.1.2). To test another server, set `SERVATRICE_IMAGE` for that run.

```sh
SERVATRICE_IMAGE=ghcr.io/cockatrice/servatrice:2026-05-08-Release-3.0.0 npm run test:e2e
```

Global setup prints the version the server advertises. Specs decide what to skip with `serverHas()` from `e2e/fixtures/serverVersion.ts`, which reads that version, never the image name. Older servers aren't part of regular runs. Use fresh Compose volumes when switching server versions because the database schema can change.

If the host lacks WebKit libraries, run the browser in a matching Playwright container. With the app built and the test server running, use these commands from `packages/webatrice` on a Linux host with Docker. Wait for the browser server to start before running the tests.

```sh
version=$(node -p "require('@playwright/test/package.json').version")
docker run -d --rm --init --name pw-server --network host --workdir /home/pwuser --user pwuser \
  "mcr.microsoft.com/playwright:v${version}-noble" npx -y "playwright@${version}" run-server --port 3000 --host 127.0.0.1
PW_TEST_CONNECT_WS_ENDPOINT=ws://127.0.0.1:3000/ npx playwright test --project=webkit
docker stop pw-server
```
