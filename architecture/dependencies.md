# Direct npm dependencies

Before dropping a package, check what would take over its job. Even a package with no app imports can supply a styling engine, a test environment or a type that another project needs.

[Material UI](#material-ui) · [Screens and interaction](#screens-and-interaction) · [Forms and languages](#forms-and-languages) · [Data and transport](#data-and-transport) · [Build and release](#build-and-release) · [Tests](#tests) · [Lint](#lint)

In **Declared by**, [Root](../package.json), [Webatrice](../packages/webatrice/package.json), [Datatrice](../packages/datatrice/package.json) and [Sockatrice](../packages/sockatrice/package.json) link to the manifests. A workspace name without a suffix means `dependencies`. **dev** covers development tools and local builds or tests. A **peer** needs a compatible copy in the consuming project. An **optional peer** is needed only for certain entry points. One package can serve several roles.

The alternatives and checks are suggestions. **Small** means one area, **medium** covers shared behavior and **large** spans screens or public APIs. These are estimates. A package’s current use may be clear even when the original reason for choosing it is unknown.

## Material UI

**Keep Material UI and Emotion together while the app still uses MUI’s styling engine.** To reduce overlap, try replacing five card import icons with Lucide first. That leaves dialogs, theming and board interactions alone. [Vite](../packages/webatrice/vite.config.mts) groups Material UI and Emotion together, so the size of that file tells us little about the saving from a single swap.

| Package | Declared by | Current use | Alternative and checks |
|---|---|---|---|
| `@mui/icons-material` | Webatrice | [Close](../packages/webatrice/src/feature-widgets/card-import/CardImportDialog.tsx) and [four set ordering arrows](../packages/webatrice/src/feature-widgets/card-import/ManageSets.tsx). | Small. Remove the Vite prebundle entry with the package. Test labels, keyboard operation and disabled states at both ends of the list. |
| `lucide-react` | Webatrice | Icons throughout the app, including [the game lobby](../packages/webatrice/src/features/game/GameLobby.tsx). | Large. Maintaining our own SVG set would mean checking size, alignment and accessible names across screens. |
| `@mui/material` | Webatrice | Controls, [dialogs](../packages/webatrice/src/features/game/dialogs/RollDieDialog/RollDieDialog.tsx), theme and [shared refs for drop targets](../packages/webatrice/src/features/game/components/ui/PlayerBoard/useSeatDnd.ts). | Large. Our own controls cover some cases. Check focus, keyboard handling and drag targets after mounting and unmounting. |
| `@emotion/react`, `@emotion/styled` | Webatrice | MUI marks both peers optional in the [lockfile](../package-lock.json). Its current engine uses them for theme context, CSS and styled components. [Boot](../packages/webatrice/src/boot.tsx) sets injection order. | Large. Switching engines or moving to plain CSS requires checking computed colors and [class overrides](../packages/webatrice/src/styles/mui-overrides.css) in both color schemes. |

- **Registration.** [RegisterForm](../packages/webatrice/src/features/login/forms/RegisterForm/RegisterForm.tsx) could use our [Button](../packages/webatrice/src/components/ds/ds.tsx) and plain error text. Keep `type="submit"` because Button defaults to `button`. Test Enter and validation. [CountryDropdown](../packages/webatrice/src/components/CountryDropdown/CountryDropdown.tsx) still uses MUI.
- **Escape on the board.** [Selection](../packages/webatrice/src/features/game/hooks/useGameSelection.ts), [targeting](../packages/webatrice/src/features/game/hooks/usePendingTarget.ts) and [arrow dragging](../packages/webatrice/src/features/game/hooks/useArrowDrag.ts) look for `.MuiDialog-root[role="dialog"]`. The [selection test](../packages/webatrice/src/features/game/hooks/useGameSelection.spec.ts) puts the class and role on one element. A dialog with the role on a child would miss this check. Try a real dialog over an active selection and verify Escape closes only the top layer.
- **Shared UI.** Our [DialogShell](../packages/webatrice/src/dialogs/DialogShell/DialogShell.tsx) already handles focus, but the [modal stack](../packages/webatrice/src/hooks/modalStack.ts) and [Menu](../packages/webatrice/src/components/Menu/Menu.tsx) also recognize `.MuiModal-root`. Test nested menus, Tab containment, focus return and an inactive background. Preserve the color, card presentation and animation preferences applied by [AppThemeProvider](../packages/webatrice/src/components/AppThemeProvider/AppThemeProvider.tsx) even if the MUI theme goes.

## Screens and interaction

| Package | Declared by | Current use | Alternative and checks |
|---|---|---|---|
| `react` | Webatrice, Datatrice dev, Datatrice optional peer | Components and hooks, including [Datatrice’s React adapter](../packages/datatrice/src/react/). | Large. Another renderer would need equivalent state subscriptions and effect cleanup. Test repeated mounts and the core library without React. |
| `react-dom` | Webatrice, Datatrice dev | [Mounts the app](../packages/webatrice/src/boot.tsx), renders [portals](../packages/webatrice/src/components/Menu/Menu.tsx) and supports provider tests. | Large. Direct DOM code would need to preserve events, focus and cleanup across overlays and windows. |
| `react-router-dom` | Webatrice | [Matches screens and composes route guards](../packages/webatrice/src/AppShellRoutes.tsx). | Large. A local router must preserve navigation history, staff restrictions and reload behavior. |
| `@dnd-kit/core` | Webatrice | Sensors and [collision detection](../packages/webatrice/src/features/game/hooks/useGameDnd.ts) for board drags. | Large. Native pointer handlers would need to handle overlapping zones, cancellation and drops across seats. |
| `@dnd-kit/utilities` | Webatrice | [Vite prebundles it](../packages/webatrice/vite.config.mts). No direct app import found. | Small. Try removing the declaration and hint together. Check a clean dev startup, a production build and board drags. `@dnd-kit/core` still depends on it. |
| `motion` | Webatrice | Animates [the hand](../packages/webatrice/src/features/game/components/ui/HandZone/HandZone.tsx) under the [board preference](../packages/webatrice/src/features/game/components/ui/BoardMotionConfig/BoardMotionConfig.tsx). | Medium. Compare native Web Animations for mid-slide reversal, flipped hands, clipping and reduced motion. |
| `react-window` | Webatrice | [VirtualRows](../packages/webatrice/src/components/VirtualList/VirtualList.tsx) renders a window into long lists. | Medium. Custom windowing must preserve focus and scrolling to a row as a busy room updates. |
| `flag-icons` | Webatrice | [Country codes map to flag SVGs](../packages/webatrice/src/images/countries/_Countries.ts). | Small. Try serving the existing flags separately before maintaining custom artwork. Compare requests on startup and in a crowded room. |
| `@fontsource/inter`, `@fontsource/space-grotesk`, `@fontsource/jetbrains-mono` | Webatrice | [Local text, heading and monospace fonts](../packages/webatrice/src/styles/fonts.css). [HTML](../packages/webatrice/index.html) preloads the first two. | Medium. Fewer weights or system fonts can change wrapping and column alignment. Check translated screens, numbers and preload paths. |

## Forms and languages

| Package | Declared by | Current use | Alternative and checks |
|---|---|---|---|
| `react-hook-form`, `@hookform/resolvers` | Webatrice | [Registration](../packages/webatrice/src/features/login/forms/RegisterForm/RegisterForm.tsx) uses the first for field state and submission, the second to map Zod errors to fields. | Large for native forms, medium for a local adapter. Check resets, conditional fields and server errors alongside schema errors. |
| `zod` | Webatrice | Validates [form inputs](../packages/webatrice/src/features/login/forms/RegisterForm/registerFormSchema.ts) and [saved Home data](../packages/webatrice/src/services/storage/homeSnapshot.ts). | Large. Handwritten checks must keep parsing and error reporting consistent. Test malformed and older saved data. |
| `i18next`, `react-i18next` | Webatrice | [Language setup](../packages/webatrice/src/i18n.ts) loads resources and chooses fallbacks. React hooks refresh translated screens. | Large. A custom loader and hooks need live switching, failed-download recovery and fallback for missing messages. |
| `i18next-browser-languagedetector` | Webatrice | [Checks](../packages/webatrice/src/i18n.ts) the query string, local storage, browser and HTML language in order. Detector caching is off. | Small. For a local detector, test precedence, regional variants and blocked storage. |
| `i18next-icu`, `intl-messageformat` | Webatrice | The [ICU adapter](../packages/webatrice/src/i18n.ts) requires the formatter as a peer. [Catalog checks](../packages/webatrice/scripts/check-i18n.mjs) also import it directly. | Large. Switching to native Intl would leave message parsing to us. Test plurals, interpolation and invalid translations. |

## Data and transport

The two `@cockatrice` libraries run in Webatrice and ship separately. For changes to peers or public types, check [packed exports](../scripts/packed-libraries.test.mjs) and [an isolated install](../packages/datatrice/README.md#development-inside-the-webatrice-monorepo). A dependency shared at the repository root can hide a missing declaration. Test core use first, then add the optional React and Vitest integrations.

| Package | Declared by | Current use | Alternative and checks |
|---|---|---|---|
| `@cockatrice/sockatrice` | Webatrice, Datatrice dev, Datatrice peer | [WebClient](../packages/sockatrice/src/WebClient.ts) connects commands, WebSocket traffic and callbacks. Datatrice’s dev entry tells Turbo to build Sockatrice first. | Large. Moving transport into the app ties protocol changes to UI releases. Check public imports, reconnects and command replies against Servatrice. |
| `@cockatrice/datatrice` | Webatrice | [Response handlers](../packages/datatrice/src/api/attachResponseHandlers.ts) update shared server, room and game state. | Large. App-only reducers would lose a reusable API. Check a join reply, a later roster event and independent consumers. |
| `@bufbuild/protobuf` | Webatrice, Datatrice dev, Datatrice peer, Sockatrice | [Encodes messages and reads extensions](../packages/sockatrice/src/services/ProtobufService.ts). Generated schemas cross both library boundaries. | Large. Change generator and runtime together. Check binary round trips, field presence, extensions and compatible schema types across packages. |
| `@noble/hashes` | Sockatrice | Handles [login challenges](../packages/sockatrice/src/utils/passwordChallenge.ts). Also backs up [legacy hashing](../packages/sockatrice/src/utils/passwordHasher.ts) when Web Crypto digest is unavailable. | Medium effort, high risk. Another maintained implementation must match challenge and legacy logins, saved credentials and fallback behavior. |
| `dompurify` | Sockatrice | [Filters server HTML](../packages/sockatrice/src/utils/sanitizeHtml.util.ts). If the instance lacks a `sanitize` method, the helper returns its input unchanged. | Medium effort, high risk. Plain text loses formatting. Check allowed tags, links, rejected markup and callers without a DOM before changing this boundary. |
| `@reduxjs/toolkit` | Webatrice, Datatrice dev, Datatrice peer | [Builds the store and registers listeners](../packages/datatrice/src/store/createStore.ts) with [app extensions](../packages/webatrice/src/store/index.ts). | Large. A custom store must preserve update ordering, listener effects and host extensions under repeated events. |
| `react-redux` | Webatrice, Datatrice dev, Datatrice optional peer | Connects components to the store through [typed hooks](../packages/datatrice/src/react/hooks.ts). | Large. Custom subscriptions risk stale views and extra renders. Check selector updates and provider teardown. |
| `redux`, `redux-thunk`, `reselect` | Datatrice | Toolkit installs all three. Datatrice also exposes their types through [dispatch](../packages/datatrice/src/react/hooks.ts), [listener middleware](../packages/datatrice/src/store/listenerMiddleware.ts) and [selectors](../packages/datatrice/src/store/server/server.selectors.ts). | Medium. Narrower public types could hide these names but lose inference. Inspect emitted declarations and typecheck an isolated consumer in Bundler and NodeNext modes. |
| `dequal` | Datatrice | Compares [attachment maps](../packages/datatrice/src/store/games/game.selectors.ts) and [room updates](../packages/datatrice/src/store/rooms/rooms.listeners.ts) to reuse unchanged data. | Medium. A local comparator must detect nested changes and preserve references on identical events. |
| `dexie` | Webatrice | [IndexedDB schemas and transactions](../packages/webatrice/src/services/dexie/DexieService.ts) for cards, settings, hosts and replays. | Large. Native IndexedDB leaves upgrades and subscriptions to us. Verify populated databases, concurrent edits and failed writes. |

## Build and release

| Package | Declared by | Current use | Alternative and checks |
|---|---|---|---|
| `turbo` | Root dev | [Orders and caches workspace tasks](../turbo.json). | Medium. Plain npm scripts need explicit ordering. Compare clean and cached builds after a protocol change. |
| `fs-extra` | Webatrice dev | [Prebuild](../packages/webatrice/prebuild.js) reads translation files and writes the merged catalog and commit ID. | Small. Try Node file APIs. Compare exact outputs, translation-only mode, missing directories, duplicate keys, malformed JSON and failed writes. Changesets still installs it. |
| `vite`, `@vitejs/plugin-react` | Webatrice dev | [Dev server, React refresh and app bundling](../packages/webatrice/vite.config.mts). Vite also [builds the worker](../packages/webatrice/scripts/service-worker-plugin.mjs). | Large. Another bundler must preserve refresh, browser targets, route splitting and worker updates. Test an old tab across builds. |
| `tsup` | Datatrice dev, Sockatrice dev | Bundles ES modules for [Datatrice](../packages/datatrice/tsup.config.ts) and [Sockatrice](../packages/sockatrice/tsup.config.ts) with explicit JS extensions. | Medium. Try Vite library mode only with checks for every packed entry, native Node imports and the keepalive worker path. |
| `typescript` | Webatrice dev, Datatrice dev, Sockatrice dev | Typechecks workspaces, emits [library declarations](../packages/datatrice/package.json) and parses code in [translation checks](../packages/webatrice/scripts/check-i18n.mjs). | Large. Compare diagnostics, namespace exports, declaration imports and catalog checks before switching compilers. |
| `@bufbuild/buf`, `@bufbuild/protoc-gen-es`, `@bufbuild/protoplugin` | Sockatrice dev | [Buf runs generation](../packages/sockatrice/buf.gen.yaml). The ES plugin emits message bindings. The [local plugin](../packages/sockatrice/buf.gen.plugin.mjs) uses protoplugin for exports and command helpers. | Large. A different generator or handwritten bindings must track the protocol. Compare generated types and exercise live commands and events. |
| `tailwindcss`, `postcss`, `autoprefixer` | Webatrice dev | [PostCSS runs Tailwind utilities and browser prefixing](../packages/webatrice/postcss.config.mjs). [Board tests](../packages/webatrice/src/__test-utils__/boardStyles.ts) compile utilities too. | Large for plain CSS, smaller for prefix changes alone. Compare emitted rules and board layouts at supported browser versions. |
| `@types/node` | Webatrice dev, Datatrice dev, Sockatrice dev | [Compiler settings](../packages/webatrice/tsconfig.json) include Node APIs. | Small if equivalent typings become available. Handwritten definitions drift. Check all type targets and minimum supported library environments. |
| `@types/react`, `@types/react-dom` | Webatrice dev, Datatrice dev | JSX, hooks and renderer types for app and [consumer fixtures](../scripts/packed-libraries.test.mjs). | Small with equivalent bundled types. Match renderer versions and compile the optional React entry in isolation. |
| `@changesets/cli` | Root dev | [Versions and changelogs](../package.json) follow [cross-package rules](../.changeset/README.md#cross-package-coordination). | Large. Custom versioning must track peer ranges. Check CLI and action compatibility and simulate a standalone Sockatrice major triggering a Datatrice major. |
| `husky` | Root dev | Installs the [pre-commit hook](../.husky/pre-commit) that regenerates and stages the catalog. | Small. Native Git hooks need a setup step. Check a fresh clone and the staged diff. |

## Tests

The [root manifest](../package.json) repeats the workspaces’ Vitest and V8 coverage declarations so test helpers can resolve them. Check a clean install with [jest-dom](../packages/webatrice/src/setupTests.ts) before removing a duplicate declaration.

| Package | Declared by | Current use | Alternative and checks |
|---|---|---|---|
| `vitest` | Root dev, Webatrice dev, Datatrice dev, Sockatrice dev, Sockatrice optional peer | Unit and integration runner, plus [live protocol tests](../packages/sockatrice/vitest.e2e.config.ts). Sockatrice’s [testing entry points](../packages/sockatrice/README.md#installation) require it. | Large. Node’s runner would need equivalent mocks, setup hooks and isolation. Test exported helpers alongside internal suites. |
| `@vitest/coverage-v8` | Root dev, Webatrice dev, Datatrice dev, Sockatrice dev | [V8 coverage and thresholds](../packages/datatrice/vitest.config.ts). | Medium. Keep the provider compatible with Vitest. Compare uncovered branches and threshold failures before changing providers. |
| `jsdom` | Webatrice dev, Datatrice dev, Sockatrice dev | [Simulates the browser in unit tests](../packages/sockatrice/vitest.config.ts). | Large. Moving tests to browsers would change setup and resource use. Compare fidelity and runtime on representative cases. |
| `fake-indexeddb` | Webatrice dev | [Installs an in-memory IndexedDB before Dexie opens](../packages/webatrice/integration/src/helpers/setup.ts). | Medium. Browser tests could replace it if they cover migrations, transactions and failure paths at acceptable cost. |
| `npm-run-all2` | Webatrice dev, Sockatrice dev | `run-s` sequences [browser](../packages/webatrice/package.json) and [protocol](../packages/sockatrice/package.json) tests and runs Docker cleanup after a test failure. | Medium. A Node script with `finally` could replace `--continue-on-error`. Preserve the exit status. Check interruptions and cleanup failures on Linux and Windows. |
| `ws`, `@types/ws` | Webatrice dev, Sockatrice dev | Client and types for [server readiness](../packages/webatrice/e2e/global-setup.ts) and [binary connections in jsdom](../packages/sockatrice/e2e/setup/inject-websocket.ts). | Medium. Node’s WebSocket would require event API changes. Test readiness, binary frames, reconnects and shutdown. |
| `@testing-library/react` | Webatrice dev, Datatrice dev | Renders [components and hooks](../packages/datatrice/src/react/hooks.spec.tsx) and exposes DOM queries. | Large. Local helpers must preserve accessible queries, update timing and cleanup across suites. |
| `@testing-library/dom` | Webatrice dev | Required peer of React Testing Library in the [lockfile](../package-lock.json), even without a direct app import. | Small. Relying on automatic peer installation risks inconsistent resolution. Check a clean install and role queries in both React workspaces. |
| `@testing-library/user-event`, `@testing-library/jest-dom` | Webatrice dev | [Dialog tests](../packages/webatrice/src/dialogs/DialogShell/DialogShell.spec.tsx) simulate user input and use [DOM assertions](../packages/webatrice/src/setupTests.ts). | Medium. Manual event dispatch can skip focus changes. Verify typing, Tab order, disabled controls and failing assertions. |
| `@playwright/test` | Webatrice dev | Drives [browser sessions with Servatrice](../packages/webatrice/playwright.config.ts) and [local layouts](../packages/webatrice/layout-tests/playwright.config.ts). | Large. Another runner needs equivalent multi-user fixtures, network controls and failure traces across Chromium, Firefox and WebKit. |
| `@babel/compat-data`, `caniuse-lite` | Webatrice dev | [Browser compatibility tests](../packages/webatrice/src/utils/browserCompatibility.spec.ts) check syntax and API support respectively. | Small code change but ongoing data upkeep for handwritten tables. Verify an unsupported target fails. |

## Lint

| Package | Declared by | Current use | Alternative and checks |
|---|---|---|---|
| `eslint`, `@eslint/js`, `typescript-eslint`, `globals` | Webatrice dev, Datatrice dev, Sockatrice dev | [Lint configuration](../packages/webatrice/eslint.config.mjs) combines the runner, JS rules, TypeScript parser and rules, and known environment names. | Large. Compare a replacement on deliberate errors and valid browser and Node code in all workspaces. |
| `eslint-plugin-boundaries`, `eslint-import-resolver-typescript` | Webatrice dev, Datatrice dev, Sockatrice dev | [Layer rules](../packages/webatrice/eslint.boundaries.mjs) resolve TypeScript imports, including aliases. | Medium. A local check must follow aliases and re-exports. Try forbidden and permitted imports. |
| `eslint-plugin-import-x` | Datatrice dev | [Detects cycles](../packages/datatrice/eslint.config.mjs) even between modules allowed to import each other. | Medium. Consolidate only if a replacement also catches a cycle inside one layer. |
| `eslint-plugin-react-hooks`, `eslint-plugin-i18next` | Webatrice dev | [App rules](../packages/webatrice/eslint.config.mjs) check hook order, effect dependencies and untranslated text. | Medium. Test local rules against conditional hooks, missing dependencies, raw UI strings and permitted literals. |
| `espree` | Webatrice dev | [Parses preflight as ES5](../packages/webatrice/eslint.config.mjs) before modern syntax can slip into the browser check. | Small. ESLint also depends on it. Try the default parser only if it accepts the current script and rejects modern syntax. |

## Keeping this list useful

When changing a dependency, update its row if the package, workspace, role or reason changes. Check the four manifests against their entries in the [lockfile](../package-lock.json), including `peerDependenciesMeta`. Leave resolved versions there. For a version-only bump, keep the existing rationale unless the behavior changes.

[Dependabot](automation.md#dependabot) proposes updates. License compatibility, security advisories and performance need separate checks. For a proposed replacement, compare ongoing maintenance and behavior as well as what actually ships to players.
