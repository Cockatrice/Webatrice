# Sockatrice

WebSocket client layer for [Cockatrice](https://github.com/Cockatrice/Cockatrice).
Developed inside the [Webatrice monorepo](https://github.com/Cockatrice/Webatrice) and published independently to GitHub Packages.

## Installation

Sockatrice ships ES modules. The core library requires Node 20.19.0 or later when running on Node.js.

Sockatrice is published to **GitHub Packages** under the `@cockatrice` scope.
Add this to your project's `.npmrc`:

```
@cockatrice:registry=https://npm.pkg.github.com
```

…and authenticate with a GitHub personal access token that has the
`read:packages` scope (see [GitHub's docs][gh-pkg-auth]). Then:

```sh
npm install @cockatrice/sockatrice
```

The `/testing` and `/testing/setup-hooks` entry points require Vitest `^5.1.2`. Vitest 5.1.2 supports Node `^22.12.0 || ^24.0.0 || >=26.0.0`. Application code can use the core library without Vitest.

### Upgrading to 5.x

The wire protocol remains at version 14. Generated messages now require additional properties such as `ServerInfo_Room.channelList`. Install `@bufbuild/protobuf@^2.17.0` and use `create` to fill in omitted fields.

```ts
import { create } from '@bufbuild/protobuf';
import { ServerInfo_RoomSchema } from '@cockatrice/sockatrice/generated';

const room = create(ServerInfo_RoomSchema, { name: 'Lobby' });
```

If you implement `ISessionResponse.loginFailed`, accept an optional `WebsocketTypes.LoginFailure` and read the server code from `failure?.responseCode`. A local failure may have no server code.

[gh-pkg-auth]: https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry#authenticating-to-github-packages

## Development (inside the Webatrice monorepo)

Sockatrice lives at `packages/sockatrice/` in the [Webatrice monorepo](https://github.com/Cockatrice/Webatrice). For development, use Node.js 24.24.0 and npm 11.21.3. Clone the monorepo, then:

```sh
npm install                                            # at the monorepo root
npm run -w @cockatrice/sockatrice proto:generate       # populates src/generated/
npm run -w @cockatrice/sockatrice build
```

The root `npm install` runs `assets:submodule`, which initializes the
shared `vendor/cockatrice` submodule with a sparse-checkout that includes
`libcockatrice_protocol/`. `proto:generate` then runs `buf generate`
against those proto sources into `src/generated/`.

## Scripts

| Script | Purpose |
|---|---|
| `npm test` | Unit tests (vitest, jsdom). |
| `npm run test:integration` | Integration tests against a mocked WebSocket. |
| `npm run typecheck` | Checks the library and all three test suites with TypeScript 7. Run `npm run build` first in this package because e2e tests import `dist/`. The root typecheck builds it automatically. |
| `npm run lint` | ESLint with module boundaries. |
| `npm run build` | Runs `proto:generate` via the `prebuild` hook, bundles ESM with `tsup`, then emits `.d.ts` with TypeScript 7. |
| `npm run proto:generate` | Runs `buf generate` from `../../vendor/cockatrice/libcockatrice_protocol/` into `src/generated/`. |

## Public API

In Node.js without a window, `ISessionResponse.serverMessage` receives the original HTML. Treat it as untrusted text. Once a browser window is available, Sockatrice sanitizes subsequent messages before calling the handler.

```ts
import {
  WebClient,
  SessionCommands,
  RoomCommands,
  GameCommands,
  AdminCommands,
  ModeratorCommands,
  SessionEvents,
  RoomEvents,
  GameEvents,
  setPendingOptions,
  consumePendingOptions,
  generateSalt,
  passwordSaltSupported,
  hashPassword,
} from '@cockatrice/sockatrice';

import { WebsocketTypes } from '@cockatrice/sockatrice/types';

import { Command_Login_ext, Command_LoginSchema } from '@cockatrice/sockatrice/generated';
```

## Releasing

Sockatrice and Datatrice use [Changesets](https://github.com/changesets/changesets) for versioning. See the [release and recovery guide](../../.changeset/README.md) for details.

1. After a change, run `npx changeset` at the monorepo root and pick a bump (`patch` / `minor` / `major`) plus a summary.
2. Commit the resulting `.changeset/*.md` file alongside your code change and merge.
3. [Changesets Version PR](../../.github/workflows/changesets.yml) opens a **"Version Packages"** PR that consumes pending changesets, bumps versions, and updates each library's `CHANGELOG.md`.
4. Once that PR merges and CI passes, [Release](../../.github/workflows/release.yml) attests and publishes each changed library to GitHub Packages.

## Semver policy

A **major** bump is required when any of these change:

- `PROTOCOL_VERSION` — desktop/server compatibility break.
- The `IWebClientResponse` interface (shape, method signatures, removals).
- Any exported type or function signature reachable via the `exports` map (`.`, `./generated`, `./types`, `./testing`, `./testing/setup-hooks`).

**Minor** bumps cover additive exports, additive proto fields, and new optional methods. **Patch** bumps cover bug fixes and internal refactors with no surface change.

Changesets promotes Datatrice to a major release when a new Sockatrice major falls outside its peer range. Include both packages in a changeset when changing both APIs.

## License

GPL-2.0-or-later. See [LICENSE](LICENSE).

## Module boundaries

- `src/generated/**` — proto-generated code. Imports nothing from the rest of the
  repo (enforced by `eslint-plugin-boundaries`).
- Everything else — may import from `src/generated/**` only via relative paths
  pointing at `src/generated/index.ts`.
