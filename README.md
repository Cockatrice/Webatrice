# Webatrice

The Cockatrice web client — a React/TypeScript SPA that connects to a Servatrice server over a WebSocket.

## Application Architecture

![Application Architecture](architecture/simple.png?raw=true "Application Architecture")

For the full set of diagrams (detailed layer map + command/response/event sequence) and the `npm run diagram` scripts that regenerate them, see [architecture/](architecture/). For prose — WebSocket layering, Redux store shape, test conventions — see [.github/instructions/root.instructions.md](.github/instructions/root.instructions.md).

## Stack

React 19 + TypeScript, built with [Vite](https://vite.dev/) 8. State via Redux Toolkit, UI via MUI v9, tests via Vitest. Sockatrice generates the protobuf bindings and exports them from `@cockatrice/sockatrice/generated`.

## Prerequisites

- For development, use Node.js 24.24.0 and npm 11.21.3. Sockatrice and Datatrice support Node.js 20.19.0 and later for consumers.

## Supported browsers

Webatrice supports desktop Chrome and Edge 111+, Firefox 114+, and Safari 16.4+ on macOS. Phones and tablets are unsupported.
The browser targets are declared in `packages/webatrice/package.json` `browserslist` (which also drives autoprefixer) and pinned as the Vite
build target in `vite.config.mts`. The e2e suite runs on Chromium, Firefox and WebKit.

Before the app loads, a small classic script (`public/preflight.js`) checks that the browser can run it. When something
required is missing (modern JavaScript syntax, ES modules, BigInt, WebSocket, IndexedDB, ResizeObserver, …), it shows an
"Unsupported Browser" screen naming what is missing, and the app bundle is not downloaded.

Serve the page over `https://` to protect it in transit. The clipboard requires a secure context such as HTTPS or localhost. When the browser
doesn't expose Web Crypto's digest API, the client uses a local hashing library. Sign-in uses the challenge
advertised by Servatrice 3.1 or the older salted password protocol on 3.0. Servers without either capability
can still receive a typed password directly.

## Getting started

```bash
npm install
npm start
```

`npm install` initializes the `vendor/cockatrice` git submodule (sparse-checked-out to `libcockatrice_protocol/` for Sockatrice's proto generation) via the `prepare` hook. `servatrice.sql` no longer lives in the submodule — the e2e stack extracts it from the pinned `ghcr.io/cockatrice/servatrice` image at compose time. `npm start` runs Turborepo (`turbo run dev`), which builds the `@cockatrice/*` packages in dependency order, then boots the Vite dev server and opens a browser tab at [http://localhost:5173](http://localhost:5173) automatically (configured via `server.open` in `vite.config.mts`). The first start runs `prebuild.js` via webatrice's `predev` hook to merge i18n catalogs, so give it a moment.

## Scripts

### Dev & build

- `npm start` — build packages in dependency order + start the Vite dev server via Turborepo (`turbo run dev`; runs `prebuild.js` first via `predev`)
- `npm run build` — production build into `build/` (also runs the prebuild hooks)
- `npm run preview` — serve the built `build/` output locally to smoke-test a production build

### Tests

From the repository root, `npm test` runs unit tests across all workspaces and `npm run test:integration` runs integration tests. After a fresh install or a library change, run `npm run build` before using the focused app commands below.

- `npm run -w @cockatrice/webatrice test -- MoveDeckDialog` — run matching unit specs
- `npm run -w @cockatrice/webatrice test:watch` — watch for changes
- `npm run -w @cockatrice/webatrice test:coverage` or `npm run -w @cockatrice/webatrice test:integration:coverage` — collect coverage
- `npm run -w @cockatrice/webatrice test:layout -- --project=chromium` — check the layout in a local Playwright harness without Servatrice. Install Chromium once with `npm run -w @cockatrice/webatrice test:e2e:install-browsers -- chromium`.
- `npm run -w @cockatrice/webatrice test:layout -- --project=chromium --grep @smoke` — run the four layout checks CI uses when testing the app. They cover a crowded chat dock, a four-player board, the room user list and reloading a route.

`npm run test:e2e` runs the [Sockatrice protocol tests](packages/sockatrice/e2e/) and [Webatrice browser tests](packages/webatrice/e2e/) against Servatrice using Docker Compose. The app suite builds Webatrice and runs Playwright on Chromium, Firefox and WebKit.

### Quality

- `npm run lint` checks all workspaces. Use `npm run -w @cockatrice/webatrice lint:fix` for automatic fixes in the app.
- `npm run golden` runs lint, unit tests and integration tests across the workspaces, plus the app’s translation checks. Run `npm run typecheck` separately.

The required **CI Success** check summarizes the [workflow](.github/workflows/ci.yml). CI always checks path casing and tests the [routing rules](scripts/ci-changes.mjs).

- Recognized documentation changes alone, including package READMEs, skip the app and library suites. PRs that add or edit a changeset still validate it, even when nothing else changes.
- App-only changes run the app suite on all three browsers. Datatrice changes also run the Datatrice suite.
- Changes to Sockatrice, shared files, server inputs or unrecognized paths trigger the full suite. Version PRs run it too because they update package changelogs.

### i18n

- `npm run -w @cockatrice/webatrice translate` regenerates the source catalog.
- `npm run -w @cockatrice/webatrice i18n:check` checks the catalogs and `python3 scripts/check-transifex.py` validates [the Transifex configuration](.tx/config). Both checks run offline in CI.

The [Update Translations workflow](.github/workflows/translations-pull.yml) downloads translations with `TX_TOKEN` and opens a PR. It runs on a schedule or by manual dispatch on the `master` branch of `Cockatrice/Webatrice`.

## Generated files

Produced by `prebuild.js` on every `npm start` / `npm run build`. Don't edit them by hand:

| File | Tracked? | Notes |
|---|---|---|
| `src/server-props.json` | Gitignored | Build metadata including the current git SHA. Written by `prebuild.js`; only appears after a first local run. |
| `src/images/countries/*.svg` | Gitignored | Country flag SVGs copied from `vendor/cockatrice/cockatrice/resources/countries/` (sparse-checkout from the Cockatrice submodule). Materialized by `prebuild.js`. |
| `src/i18n-default.json` | **Committed** | Merged i18n catalog. Regenerate with `npm run translate` and commit whenever it changes. |

## Analytics on custom hosts

Webatrice ships with Google Analytics disabled. To enable it, put your measurement ID in `env.json` beside `index.html`, for example `{"RR_GA_KEY":"G-XXXXXXXXXX"}`. Restore `{"RR_GA_KEY":""}` to disable analytics on the next reload. Serve the file with `Cache-Control: no-store` and check that `env.json?sw-disable` returns the current JSON. The app starts without analytics if it cannot read a valid ID.

If your deployment writes `env.js`, switch to `env.json` for releases that ship it. Clear the unused file on upgrades and rollbacks. The [Deploy workflow](.github/workflows/deploy.yml) handles both formats automatically.

## Further reading

- [.github/instructions/root.instructions.md](.github/instructions/root.instructions.md) — architecture deep dive, conventions, and domain-knowledge invariants for working in this directory (the canonical AI-tool instruction surface for this package)
- [Vite docs](https://vite.dev/guide/) · [React docs](https://react.dev/) · [Vitest docs](https://vitest.dev/)
