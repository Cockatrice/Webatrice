# Webatrice

The Cockatrice web client — a React/TypeScript SPA that connects to a Servatrice server over a WebSocket.

## Application architecture

![Webatrice sends commands to Servatrice through Sockatrice. Datatrice turns replies and events into Redux updates.](architecture/simple.png)

**New to the code? Start with the [architecture guide](architecture/README.md).** It follows a player from [joining a room](architecture/README.md#joining-a-room) to seeing another player arrive, and covers startup, browser storage and how to update the diagrams.

- The [dependency register](architecture/dependencies.md) explains what each package does and the trade-offs behind choices such as [building our own controls](architecture/dependencies.md#our-own-controls).
- The [services guide](architecture/services.md) lists when the client contacts other sites and what it sends.
- [Build and automation](architecture/automation.md) covers [checks to run before pushing](architecture/automation.md#check-your-change-before-pushing), CI, [Dependabot updates](architecture/automation.md#dependabot), translations, versioning, publication and deployment.

## Stack

React 19 + TypeScript, built with [Vite](https://vite.dev/) 8. State via Redux Toolkit, UI via [our own components](architecture/dependencies.md#our-own-controls) and Tailwind. Tests via Vitest. Sockatrice generates the protobuf bindings and exports them from `@cockatrice/sockatrice/generated`.

## Prerequisites

- For development, use Node.js 24.24.0 and npm 11.21.3. The core APIs of Sockatrice and Datatrice support Node.js 20.19.0 and later. Sockatrice’s optional testing helpers require Vitest `^5.1.2`, which does not support Node.js 20.

## Supported browsers

Webatrice supports desktop Chrome and Edge 111+, Firefox 128+, and Safari 16.4+ on macOS. Phones and tablets are unsupported.
The browser targets are declared in `packages/webatrice/package.json` `browserslist` and pinned as the Vite
build target in `vite.config.mts`, which also decides the CSS prefixes. Tailwind 4 needs at least these versions. The e2e suite runs on Chromium, Firefox and WebKit.

Before the app loads, a small classic script (`public/preflight.js`) checks that the browser can run it. When something
required is missing (modern JavaScript syntax, ES modules, BigInt, WebSocket, IndexedDB, ResizeObserver, …), it shows an
"Unsupported Browser" screen naming what is missing, and the app bundle is not downloaded.

Serve the page over `https://` to protect it in transit. The clipboard requires a secure context such as HTTPS or localhost. When the browser
doesn't expose Web Crypto's digest API, the client uses a local hashing library. Sign-in uses the challenge
advertised by Servatrice 3.1 or the older salted password protocol on 3.0. Servers without either capability
can still receive a typed password directly.

## Saving large decks

Stock Servatrice 3.0 and 3.1.2 can report a successful save after cutting off a deck at 65,535 bytes. Webatrice checks the UTF-8 size of the final deck XML before uploading, updating, moving or sharing it from the editor. Printing details and XML escaping can make a small source file exceed the limit.

If a deck is too large, use **Export deck** and choose **Cockatrice (.cod)** to keep your edits, notes and printing details. A game draft stays in memory only for this session. Shorten the deck or split it into smaller decks to save it on the server. Webatrice applies the same limit to custom servers because the protocol does not advertise their storage capacity. It cannot check XML that the server generates itself, including shares made from a stored deck or folder.

## Getting started

```bash
npm install
npm start
```

`npm install` runs the [prepare script](package.json). It initializes the Cockatrice protocol submodule, generates Sockatrice’s protobuf bindings, runs the app’s prebuild and sets up Git hooks. `npm start` builds the libraries in dependency order and opens the Vite dev server at [http://localhost:5173](http://localhost:5173) by default.

## Scripts

### Dev & build

- `npm start` — build packages in dependency order + start the Vite dev server via Turborepo (`turbo run dev`; runs `prebuild.js` first via `predev`)
- `npm run build` — build the app in `packages/webatrice/build/`. Turbo caches library builds but always rebuilds the app to include the current commit SHA and date.
- `npm run preview` — build the app and serve it locally.

### Tests

From the repository root, `npm test` runs unit tests across all workspaces and `npm run test:integration` runs integration tests. After a fresh install or a library change, run `npm run build` before using the focused app commands below.

- `npm run -w @cockatrice/webatrice test -- MoveDeckDialog` — run matching unit specs
- `npm run -w @cockatrice/webatrice test:watch` — watch for changes
- `npm run -w @cockatrice/webatrice test:coverage` or `npm run -w @cockatrice/webatrice test:integration:coverage` — collect coverage
- `npm run -w @cockatrice/webatrice test:layout -- --project=chromium` — check the layout in a local Playwright harness without Servatrice. Install Chromium once with `npm run -w @cockatrice/webatrice test:e2e:install-browsers -- chromium`.
- `npm run -w @cockatrice/webatrice test:layout -- --project=chromium --grep @smoke` — run the four layout checks CI uses when testing the app. They cover a crowded chat dock, a four-player board, the room user list and reloading a route.

`npm run test:e2e` runs the [Sockatrice protocol tests](packages/sockatrice/e2e/) and [Webatrice browser tests](packages/webatrice/e2e/) against Servatrice using Docker Compose. The app suite builds Webatrice and runs Playwright on Chromium, Firefox and WebKit. It uses four workers, each with its own Servatrice and database. Set `E2E_WORKERS=1` on a busy machine.

### Quality

- `npm run lint` checks all workspaces. Use `npm run -w @cockatrice/webatrice lint:fix` for automatic fixes in the app.
- `node scripts/check.mjs` is the quick check to run before pushing. It lints and typechecks the affected workspaces and runs the unit and integration specs that can reach your change. CI runs everything else.
- `node scripts/journeys.mjs smoke` checks in Chromium that you can still sign in, join a room, play a game and save a deck. Name areas such as `game` or `decks` to run their journeys instead. It needs Docker and keeps Servatrice running between runs. `node scripts/journeys.mjs stop` removes it. Do that after a Servatrice or seed change, because an existing database keeps its old contents.
- `npm run golden` runs lint, unit tests and integration tests across the workspaces, plus the app’s translation checks. Run `npm run typecheck` separately.

The required **CI Success** check summarizes the [workflow](.github/workflows/ci.yml). CI always checks path casing and tests the [routing rules](scripts/ci-changes.mjs). After a merge, master [reuses the pull request's pass](scripts/ci-reuse.mjs) when it holds exactly the files that run tested.

- Recognized documentation changes alone, including package READMEs, skip the app and library suites. PRs that add or edit a changeset still validate it, even when nothing else changes.
- App-only changes run the app suite on all three browsers. Datatrice changes also run the Datatrice suite.
- Changes to Sockatrice, shared files, server inputs or unrecognized paths trigger the full suite. Version PRs run it too because they update package changelogs.

### i18n

- `npm run -w @cockatrice/webatrice translate` regenerates the source catalog.
- `npm run -w @cockatrice/webatrice i18n:check` checks the catalogs and `python3 scripts/check-transifex.py` validates [the Transifex configuration](.tx/config). Both checks run offline in CI.

The [Update Translations workflow](.github/workflows/translations-pull.yml) downloads translations with `TX_TOKEN` and opens a PR. It runs on a schedule or by manual dispatch on the `master` branch of `Cockatrice/Webatrice`.

## Generated files

The app runs [prebuild.js](packages/webatrice/prebuild.js) during installation, before starting the dev server and before each production build. It generates two files under `packages/webatrice/`.

| File | Tracked? | Notes |
|---|---|---|
| `public/version.txt` | Gitignored | Current Git commit SHA. Vite copies it to `build/version.txt` for production. |
| `src/i18n-default.json` | **Committed** | Merged i18n catalog. Run `npm run -w @cockatrice/webatrice translate` from the root and commit any changes. |

Vite compares the WAV files in `public/sounds/` byte for byte. The app and service worker share one URL for identical recordings. Once the worker controls the page, all original sound URLs also work offline. The build checks the emitted files against the app's mapping and counts each recording once in `sw-manifest.json`.

## Analytics on custom hosts

Webatrice ships with Google Analytics disabled. To enable it, put your measurement ID in `env.json` beside `index.html`, for example `{"RR_GA_KEY":"G-XXXXXXXXXX"}`. Restore `{"RR_GA_KEY":""}` to disable analytics on the next reload. Serve the file with `Cache-Control: no-store` and check that `env.json?sw-disable` returns the current JSON. The app starts without analytics if it cannot read a valid ID.

If your deployment writes `env.js`, switch to `env.json` for releases that ship it. Clear the unused file on upgrades and rollbacks. The [Deploy workflow](.github/workflows/deploy.yml) handles both formats automatically.

## Report a bug or suggest an idea

[Open an issue](https://github.com/Cockatrice/Webatrice/issues/new/choose) and pick a form. You need a GitHub account to submit one, but not to use or test Webatrice. Issues are public, so leave out passwords and private chat.

## How work is planned

[GitHub Issues](https://github.com/Cockatrice/Webatrice/issues) is the shared plan. The current goal is a [milestone](https://github.com/Cockatrice/Webatrice/milestones), and open issues outside it are the backlog.

- **Triage.** Reports from the forms start with `needs triage`. Remove the label once the report is accepted, or close it as a duplicate or as not planned and say why.
- **Planned work.** Give each piece of planned work an issue, and close it from the pull request with `Closes #123`. Small fixes can go straight to a pull request.
- **Desktop differences.** [Cockatrice parity](docs/cockatrice-parity.md) records what differs from the desktop client. Link the issue that will close a gap.

## Further reading

- [Webatrice architecture and conventions](.github/instructions/webatrice.instructions.md)
- [WebSocket transport](.github/instructions/sockatrice-transport.instructions.md) · [Redux state](.github/instructions/webatrice-store.instructions.md) · [Testing](.github/instructions/webatrice-testing.instructions.md)
- [Vite docs](https://vite.dev/guide/) · [React docs](https://react.dev/) · [Vitest docs](https://vitest.dev/)
