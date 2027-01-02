# Build and automation

Merging a change starts CI on `master`. If the change includes a new or edited changeset, a successful run can lead to a separate **Version Packages** pull request. Merging that PR and passing CI can publish a release. Updating a live site requires a separate manual deployment.

## From a checkout to a browser build

Start with the [development prerequisites and commands](../README.md#prerequisites). The [root scripts](../package.json) coordinate three npm workspaces.

1. **Generate the protocol.** During `npm install`, `prepare` initializes the [Cockatrice submodule](../.gitmodules) at `vendor/cockatrice` and limits the checkout to `libcockatrice_protocol/`. [Buf](../packages/sockatrice/buf.gen.yaml) runs `protoc-gen-es` and a [local plugin](../packages/sockatrice/buf.gen.plugin.mjs) to generate Sockatrice’s TypeScript bindings, command parameters and event and response type maps. Sockatrice also regenerates these before a build.
2. **Prepare the app.** Installation, development startup and production builds run [prebuild.js](../packages/webatrice/prebuild.js). It merges the English strings into the committed `src/i18n-default.json` and writes the Git SHA to the ignored `public/version.txt`. [Country flags](../packages/webatrice/src/images/countries/_Countries.ts) come from `flag-icons`. The [Husky pre-commit hook](../.husky/pre-commit) regenerates and stages just the merged catalog. Check the staged diff when committing only part of a translation change.
3. **Build the libraries and app.** `npm run build` uses [Turborepo](../turbo.json) to build Sockatrice, then Datatrice, then Webatrice. Each library emits ES modules with tsup and declarations with [TypeScript 7](dependencies.md#two-typescript-compilers). A [shared script](../scripts/declaration-imports.mjs) adds explicit `.js` paths to relative imports in the declarations and points inferred `redux` and `redux-thunk` types at Redux Toolkit. Turbo can reuse library builds. The [app always rebuilds](../packages/webatrice/turbo.json) so [Vite](../packages/webatrice/vite.config.mts) picks up the latest commit, its date, the package version and public files. The [worker plugin](../packages/webatrice/scripts/service-worker-plugin.mjs) adds `sw.js` and `sw-manifest.json` to `packages/webatrice/build/`.

[Rendering the architecture diagrams](README.md#rendering-the-diagrams) is a separate task.

## Check your change before pushing

Run `node scripts/check.mjs` from the repository root, after `npm install`. The [script](../scripts/check.mjs) compares your work with `origin/master`, including uncommitted and untracked files. It lints and typechecks the affected workspaces and runs the unit and integration specs that can reach the change. It finishes by naming any browser journeys that fit.

[Journeys](../scripts/journeys.mjs) run existing browser specs for one area, such as `game` or `decks`, in Chromium against a local Servatrice. They need Docker. The [README](../README.md#quality) covers the commands and when to stop the server. Leave the full suites and the other browsers to CI.

## What CI tests

[CI](../.github/workflows/ci.yml) runs for pull requests targeting `master` and pushes to it. **Repository checks** always run. They cover path case, workspace versions and ranges in the lockfile, the Transifex configuration and offline tests of the routing, local check, release and deployment scripts. [Changed paths](../scripts/ci-changes.mjs) select the remaining jobs.

| Change | Additional checks |
|---|---|
| Only recognized Markdown, such as this guide | No app or library suites. Adding or editing a changeset in a PR still runs **Lint and typecheck**, which validates it. |
| Webatrice | **Lint and typecheck** for every workspace, with offline translation checks and [versioning tests](../scripts/version-packages.test.mjs). App unit and integration tests. Playwright on Chromium, Firefox and WebKit, plus Chromium layout smoke tests. |
| Datatrice | App checks and Datatrice unit and integration tests with coverage thresholds. |
| Sockatrice, shared files, package changelogs, diagram sources or PNGs, or an unknown change | All suites, including Sockatrice unit, integration and live protocol tests. |

**CI Success** fails on a failed or cancelled required job and accepts jobs skipped by these rules.

**After a merge**, a push to `master` can [reuse the pull request's pass](../scripts/ci-reuse.mjs). The branch must have been up to date, so that the merge holds exactly the files its run tested. CI then skips the suites and still runs the repository checks. If the change reached beyond the app, it also warms the build, npm and browser caches for later pull requests. In any other case, `master` runs every selected check.

The [app unit tests](../.github/instructions/webatrice-testing.instructions.md) use Testing Library and jsdom. Integration tests exercise real protobuf messages and Redux with a mock socket and use fake-indexeddb for Dexie. The [layout harness](../packages/webatrice/layout-tests/) runs without a server. The [protocol](../packages/sockatrice/e2e/) and [browser](../packages/webatrice/e2e/) suites use [Docker Compose](../docker/servatrice/docker-compose.e2e.yml) with MySQL. Compose takes Servatrice and its `servatrice.sql` schema from the [same pinned image](../.env.e2e). Browser tests use up to four workers, [each with its own Servatrice and database](../packages/webatrice/e2e/fixtures/server.ts). CI splits each browser across two jobs.

### How the two local actions prepare jobs

- [Install packages](../.github/actions/install-packages/action.yml) runs `npm clean-install --ignore-scripts`, bypassing `prepare`. It then runs the app prebuild unless `prebuild-webatrice` is false. See [the two files it writes](../README.md#generated-files).
- [Build libraries](../.github/actions/build-libraries/action.yml) can restore both libraries’ `dist/` directories and Sockatrice’s generated source from a cache keyed by committed inputs. On a miss it restores the protocol files from their own cache, or initializes the submodule, then builds both libraries in order. Release sets `cache: 'false'` for both library and app jobs to avoid publishing stale or incomplete output.

## Dependabot

[Dependabot](../.github/dependabot.yml) checks weekly and proposes updates in pull requests. These groups and exceptions apply to scheduled version updates.

| Source | Groups | Major updates requiring separate review |
|---|---|---|
| npm at the workspace root | `dev-deps` and `prod-deps` | All npm packages |
| GitHub Actions in workflows and local actions | `all-actions` | `changesets/action` |

Review the Changesets action and CLI together. [Action v2 requires CLI 3](../.changeset/README.md#checking-changesets-upgrades), which changed how a Sockatrice major affects Datatrice. Datatrice must also get a major bump when the new version leaves its peer range. A combined release can hide a change to that behavior, so the [versioning tests](../scripts/version-packages.test.mjs) use separate changesets.

## Translations, versions and publication

These workflows run in `Cockatrice/Webatrice` on `master`. The versioning and publication workflows independently inspect a **successful CI run for a push** and compare the tested commit with its first parent.

- [Update Translations](../.github/workflows/translations-pull.yml) runs manually or at midnight UTC on the 15th of January, April, July and October. It validates the [Transifex configuration](../.tx/config), downloads with `TX_TOKEN` and proposes changes to locale files in a PR. The regular CI translation checks run offline.
  - **A passing run doesn't prove that anything was downloaded.** The Transifex client can exit successfully without downloading a file, and the workflow then finds nothing to propose. In the run, open **Pull languages**, then **Pull translated strings from Transifex**, and look for `# Pulling files`. If it's missing, no download started. The [run on 15 October 2026](https://github.com/Cockatrice/Webatrice/actions/runs/38675086693) passed without it. Its last message is cut off, so the log alone doesn't give the reason.
  - **Nothing in this repository sends our English to Transifex.** To check that translators see the current texts, someone with access to the `cockatrice/cockatrice` project has to compare the resource named in the [configuration](../.tx/config) with `src/i18n-default.json` on `master`.
- [Changesets Version PR](../.github/workflows/changesets.yml) runs its versioning step when the push adds or edits a changeset, or on manual dispatch. With pending changesets, `npm run version-packages` consumes the notes, updates versions, ranges and changelogs, and [syncs workspace fields](../scripts/workspace-lock.mjs) in the lockfile. The action opens or updates **Version Packages** for review. If `master` advanced after CI started, the automatic run stops with an error. [Run it manually](../.changeset/README.md#how-releases-happen) once CI passes on the latest `master`.
- [Release](../.github/workflows/release.yml) has no manual dispatch. Its [checks](../scripts/release-checks.mjs) require a version change and a changelog update in the same package. A missing changelog in a coordinated release stops all publication. The tested commit, checkout and provenance source must match.

Release [tests packed library consumers](../scripts/packed-libraries.test.mjs) before publication. The [publisher](../scripts/release.mjs) verifies provenance, publishes selected libraries to **GitHub Packages** in dependency order and checks the downloaded bytes. The app archive goes to **GitHub Releases** after any libraries in the same release succeed. See the [release guide](../.changeset/README.md#release-day) for checks and recovery.

The [offline release tests](../scripts/release-checks.test.mjs) cover npm 11 and 12 JSON output. Each `npm view` lookup must identify the requested library at its registry’s `latest` version. Each `npm pack` result must match exactly one requested workspace by name, version, package ID and filename. After building both libraries, run `node --test scripts/packed-libraries.test.mjs` to check real tarballs offline with the npm version on your path. It lays them out like a nested install and rejects undeclared or bundled packages and direct `redux` or `redux-thunk` imports.

## Deployment

[Deploy](../.github/workflows/deploy.yml) runs only by manual dispatch on upstream `master`. It takes a published app tag and a target environment. The [deployment script](../scripts/deploy.py) verifies the archive and compares the public site with the SSH destination. A blank `current_sha` previews changes without uploading. Applying requires the target’s **current live SHA** from the preview. Production also requires the same release to be verified on staging. See [deployment and rollback](../.changeset/README.md#deploying-and-rolling-back).

[Deploy beta](../.github/workflows/deploy-beta.yml) runs after CI passes for a push to `master` and publishes that commit to https://webatrice.beta.cockatrice.us. One job builds the app without access to the deployment secrets. A second job uploads the result without installing any packages. It always targets staging, requires the existing environment marker, and skips a commit older than the live one. Both workflows share one queue, so a merge can't interrupt or cancel a manual deployment.
