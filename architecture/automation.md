# Build and automation

Merging a change starts CI on `master`. If the change includes a new or edited changeset, a successful run can lead to a separate **Version Packages** pull request. Merging that PR and passing CI can publish a release. Updating a live site requires a separate manual deployment.

## From a checkout to a browser build

Start with the [development prerequisites and commands](../README.md#prerequisites). The [root scripts](../package.json) coordinate three npm workspaces.

1. **Generate the protocol.** During `npm install`, `prepare` initializes the [Cockatrice submodule](../.gitmodules) at `vendor/cockatrice` and limits the checkout to `libcockatrice_protocol/`. [Buf](../packages/sockatrice/buf.gen.yaml) runs `protoc-gen-es` and a [local plugin](../packages/sockatrice/buf.gen.plugin.mjs) to generate Sockatrice’s TypeScript bindings, command parameters and event and response type maps. Sockatrice also regenerates these before a build.
2. **Prepare the app.** Installation, development startup and production builds run [prebuild.js](../packages/webatrice/prebuild.js). It merges the English strings into the committed `src/i18n-default.json` and writes the Git SHA to the ignored `public/version.txt`. [Country flags](../packages/webatrice/src/images/countries/_Countries.ts) come from `flag-icons`. The [Husky pre-commit hook](../.husky/pre-commit) regenerates and stages just the merged catalog. Check the staged diff when committing only part of a translation change.
3. **Build the libraries and app.** `npm run build` uses [Turborepo](../turbo.json) to build Sockatrice, then Datatrice, then Webatrice. Each library emits ES modules with tsup and declarations with TypeScript. A [shared script](../scripts/declaration-imports.mjs) adds explicit `.js` paths to relative imports in the declarations. Turbo can reuse library builds. The [app always rebuilds](../packages/webatrice/turbo.json) so [Vite](../packages/webatrice/vite.config.mts) picks up the latest commit date, package version and public files. The [worker plugin](../packages/webatrice/scripts/service-worker-plugin.mjs) adds `sw.js` and `sw-manifest.json` to `packages/webatrice/build/`.

[Rendering the architecture diagrams](README.md#rendering-the-diagrams) is a separate task.

## What CI tests

[CI](../.github/workflows/ci.yml) runs for pull requests targeting `master` and pushes to it. It always checks path case and workspace lockfile consistency and tests the routing, release, lockfile and deployment scripts offline. [Changed paths](../scripts/ci-changes.mjs) select the remaining jobs.

| Change | Additional checks |
|---|---|
| Only recognized Markdown, such as this guide | No app or library suites. Adding or editing a changeset in a PR still triggers typechecking and changeset validation. |
| Webatrice | TypeScript, lint, offline translation checks, Vitest unit and integration coverage, Playwright on Chromium, Firefox and WebKit, plus Chromium layout smoke tests. |
| Datatrice | App checks and Datatrice lint, unit and integration coverage. |
| Sockatrice, shared files, package changelogs, diagram sources or PNGs, or an unknown change | All suites, including Sockatrice lint, unit, integration and live protocol tests. |

**CI Success** fails on a failed or cancelled required job and accepts jobs skipped by these rules.

The [app unit tests](../.github/instructions/webatrice-testing.instructions.md) use Testing Library and jsdom. Integration tests exercise real protobuf messages and Redux with a mock socket and use fake-indexeddb for Dexie. The [layout harness](../packages/webatrice/layout-tests/) runs without a server. The [protocol](../packages/sockatrice/e2e/) and [browser](../packages/webatrice/e2e/) suites use [Docker Compose](../docker/servatrice/docker-compose.e2e.yml) with MySQL. Compose takes Servatrice and its `servatrice.sql` schema from the [same pinned image](../.env.e2e).

### How the two local actions prepare jobs

- [Install packages](../.github/actions/install-packages/action.yml) runs `npm clean-install --ignore-scripts`, bypassing `prepare`. It then runs the app prebuild unless `prebuild-webatrice` is false. Its description still names `server-props.json`. The [actual outputs](../README.md#generated-files) are the merged catalog and `public/version.txt`.
- [Build libraries](../.github/actions/build-libraries/action.yml) can restore both libraries’ `dist/` directories and Sockatrice’s generated source from a cache keyed by committed inputs. On a miss it initializes the submodule and builds both libraries in order. Release sets `cache: 'false'` for both library and app jobs to avoid publishing stale or incomplete output.

## Dependabot

[Dependabot](../.github/dependabot.yml) checks weekly and proposes updates in pull requests. These groups and exceptions apply to scheduled version updates.

| Source | Groups | Major updates requiring separate review |
|---|---|---|
| npm at the workspace root | `dev-deps` and `prod-deps` | All npm packages |
| GitHub Actions in workflows and local actions | `all-actions` | `changesets/action` |

Review the Changesets action and CLI together. The [versioning policy](../.changeset/README.md#why-the-onlyupdatepeerdependentswhenoutofrange-flag) calls for checking a standalone Sockatrice major bump. Datatrice must also get a major bump when the new version leaves its peer range. A combined release can hide a change to that behavior.

## Translations, versions and publication

These workflows run in `Cockatrice/Webatrice` on `master`. The versioning and publication workflows independently inspect a **successful CI run for a push** and compare the tested commit with its first parent.

- [Update Translations](../.github/workflows/translations-pull.yml) runs manually or at midnight UTC on the 15th of January, April, July and October. It validates the [Transifex configuration](../.tx/config), downloads with `TX_TOKEN` and proposes changes to locale files in a PR. The regular CI translation checks run offline.
- [Changesets Version PR](../.github/workflows/changesets.yml) runs its versioning step when the push adds or edits a changeset, or on manual dispatch. With pending changesets, `npm run version-packages` consumes the notes, updates versions, ranges and changelogs, and [syncs workspace fields](../scripts/workspace-lock.mjs) in the lockfile. The action opens or updates **Version Packages** for review.
- [Release](../.github/workflows/release.yml) has no manual dispatch. Its [checks](../scripts/release-checks.mjs) require a version change and a changelog update in the same package. A missing changelog in a coordinated release stops all publication. The tested commit, checkout and provenance source must match.

Release [tests packed library consumers](../scripts/packed-libraries.test.mjs) before publication. The [publisher](../scripts/release.mjs) verifies provenance, publishes selected libraries to **GitHub Packages** in dependency order and checks the downloaded bytes. The app archive goes to **GitHub Releases** after any libraries in the same release succeed. See the [release guide](../.changeset/README.md#release-day) for checks and recovery.

## Deployment

[Deploy](../.github/workflows/deploy.yml) runs only by manual dispatch on upstream `master`. It takes a published app tag and a target environment. The [deployment script](../scripts/deploy.py) verifies the archive and compares the public site with the SSH destination. A blank `current_sha` previews changes without uploading. Applying requires the target’s **current live SHA** from the preview. Production also requires the same release to be verified on staging. See [deployment and rollback](../.changeset/README.md#deploying-and-rolling-back).
