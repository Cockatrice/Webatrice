# Datatrice

Redux Toolkit server-data layer for [Sockatrice](https://github.com/Cockatrice/Webatrice/tree/master/packages/sockatrice)-based webclients (Cockatrice ecosystem).

Datatrice owns the **server data** slices of a Cockatrice webclient's Redux store: `server`, `rooms`, and `games`. It also internalizes the Sockatrice-to-store bridge (the `*ResponseImpl` classes), so consumers can wire a `WebClient` to a store in one call:

```ts
import { createStore, attachResponseHandlers, server } from '@cockatrice/datatrice';
import { SOCKATRICE_FEATURES, WebClient } from '@cockatrice/sockatrice';

const store = createStore();
const client = new WebClient(
  attachResponseHandlers(store),
  { clientid: 'my-client', clientver: '1', clientfeatures: [...SOCKATRICE_FEATURES] },
  { autojoinrooms: false, keepalive: 5000 },
);

const buddies = server.Selectors.getBuddyList(store.getState());
```

## Install

Datatrice ships ES modules. Node.js consumers require Node 20.19.0 or later.

Datatrice is published to **GitHub Packages** under the `@cockatrice` scope. Add this to your project's `.npmrc`:

```
@cockatrice:registry=https://npm.pkg.github.com
```

…and authenticate with a GitHub personal access token that has the `read:packages` scope (see [GitHub's docs][gh-pkg-auth]). Then:

```sh
npm install @cockatrice/datatrice @cockatrice/sockatrice @bufbuild/protobuf@^2.17.0 @reduxjs/toolkit@^2.11.2
```

Only `@cockatrice/datatrice/react` needs React (`^18.2.0 || ^19.0.0`) and React Redux (`^9.1.0`). Choose a React Redux release compatible with your React version.

`redux` is a required peer. npm installs it for you unless you use `--legacy-peer-deps`. Datatrice doesn't import it: it's there because React Redux's types do, and React Redux only lists it as an optional peer. Without it, those types fail to resolve under `--install-strategy=nested`.

- **With React:** use `redux@^5.0.0`, the only major React Redux 9 supports. If your project has an older one, upgrade it first: npm may only warn about the conflict, even with `--strict-peer-deps`.
- **Without React:** a project that already has Redux 3 or 4 can keep it. Datatrice and Redux Toolkit still use Toolkit's own Redux 5.
- **Other package managers:** those that don't install peers, or that check them strictly, may ask you to add `redux` yourself, even without React.

### Upgrading to 5.x

Use Sockatrice 5.x and one compatible copy of `@bufbuild/protobuf` across both libraries. Older protobuf versions can give TypeScript incompatible schema types. Redux Toolkit 2.11.2 remains supported.

Login success actions now carry a `loginId`. If your client saves credentials, call `withLoginCredential(store, loginId, receive)` synchronously during the original dispatch. The credential is unavailable when replaying the action.

[gh-pkg-auth]: https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry#authenticating-to-github-packages

## Development (inside the Webatrice monorepo)

Datatrice lives at `packages/datatrice/` in the [Webatrice monorepo](https://github.com/Cockatrice/Webatrice). For development, use Node.js 26.15.1 and npm 11.21.3. After `npm install` at the root:

```sh
npm run -w @cockatrice/sockatrice build
npm run -w @cockatrice/datatrice build
npm run -w @cockatrice/datatrice test
node --test scripts/packed-libraries.test.mjs
```

The last command packs both libraries, links their declared dependencies from the workspace in a nested layout and checks the tarballs offline. It checks types with TypeScript 6 and 7 in strict Bundler and NodeNext modes, including inferred selector types that another library re-exports. It exercises the Vitest setup hooks. It also renders both React providers and checks that `useWebClient()` returns the supplied client.

Before releasing, also install the versioned tarballs together in fresh projects outside the workspace. Use `npm install --strict-peer-deps --install-strategy=nested` and check both TypeScript modes with `skipLibCheck: false`.

1. **Core project.** Install both tarball paths, `@bufbuild/protobuf@2.17.0` and `@reduxjs/toolkit@2.11.2`. Don't add `redux` yourself: this project tests that npm supplies Redux 5. Verify the core example above and the [inferred type exports](../../scripts/fixtures/library-types.mts) without React or Vitest.
2. **The same project with React.** Add React and React DOM 18.2.0, React Redux 9.1.0, Vitest 5.1.2 and matching type packages to the project from step 1, still without adding `redux`. Run all the [consumer fixtures](../../scripts/fixtures/).
3. **Two separate projects with an older Redux.** Repeat step 1 in a new project with `redux@3.7.2` and another with `redux@4.2.1`, adding that version in the same install. Never add React to these: React Redux 9 requires Redux 5.

Repeat all three steps with the versions in the workspace lockfile, keeping the same two older Redux versions in step 3.

## Semver policy

A **major** bump is required when any of these change:

- The `Enriched.*` shapes consumers depend on (these embed Sockatrice protobuf types).
- The `App.*` enum surface.
- `attachResponseHandlers` or any exported store/action/selector signature.
- Any export reachable via the `exports` map (`.`, `./react`, `./types`, `./testing`).

**Minor** bumps cover additive exports and new optional fields. **Patch** bumps cover bug fixes and internal refactors with no surface change. Changesets promotes Datatrice to a major release when a new Sockatrice major falls outside its peer range. Include both packages in a changeset when changing both APIs.

## Public API

- `createStore(options?)` — returns a configured RTK store with listeners pre-registered.
- `rootReducer` — for consumers embedding Datatrice in a larger `combineReducers`.
- `attachResponseHandlers(store)` — returns a `WebsocketTypes.IWebClientResponse` wired to the given store.
- `isSerializable`, `storeMiddlewareOptions` — middleware helpers. The store ships with RTK's dev invariant checks disabled: state and actions carry protobuf messages at server scale, and the O(state)-per-dispatch walks froze dev sessions on busy servers. `isSerializable` remains exported for consumers that re-enable a scoped serializable check.
- `server`, `rooms`, `games` — per-slice `{ Actions, Selectors }` namespaces.

Opt-in React glue via `@cockatrice/datatrice/react`:

- `<DatatriceProvider store={...}>` — `react-redux` wrapper.
- `useWebClient()` returns the client supplied by `<WebClientProvider>` and throws outside the provider. Use `useContext(WebClientContext)` if the provider is optional and handle `null` when it is absent.
- `useAppSelector`, `useAppDispatch` — typed hooks.

Import `App`, `Enriched` and game types from `@cockatrice/datatrice/types`.

TypeScript libraries can re-export a slice’s `Actions` or `Selectors` with their inferred types. If your build reports TS2883 for one of them, update Datatrice and Sockatrice together. Some of the type names come from `@cockatrice/sockatrice/types`, so updating only one package can leave the error in place.

## License

GPL-2.0-or-later. See [LICENSE](./LICENSE).
