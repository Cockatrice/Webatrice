# Changesets

This directory is managed by [Changesets](https://github.com/changesets/changesets) for the three published packages in this monorepo:

- `@cockatrice/sockatrice` — protobuf + WebClient transport layer
- `@cockatrice/datatrice` — Redux Toolkit server-data layer (peerDeps on Sockatrice)
- `@cockatrice/webatrice` — the React web client app

All three are versioned independently (no `linked` or `fixed` group). Each release cycle bumps only the packages whose changesets touched them — plus any downstream package whose dep ranges break.

## Adding a changeset

When you make a change to any of the three packages, add a changeset describing the change:

```
npx changeset
```

This is interactive: pick which package(s) changed, pick the bump level (patch / minor / major) for each, and write a short summary. A `.md` file lands in this directory; commit it with your code change.

## How releases happen

After CI passes on a push to `master` in `Cockatrice/Webatrice`, `changesets.yml` checks the tested commit against its first parent. Adding or editing a changeset triggers the versioning action. Editing this README or deleting a changeset alone skips it. Maintainers can also run **Changesets Version PR** manually on upstream `master`.

With pending changesets, the action opens or updates a **Version Packages** PR that

- bumps the relevant package versions
- updates internal dependency ranges according to the Changesets policy below
- syncs workspace versions and internal dependency ranges in `package-lock.json`
- writes/updates `CHANGELOG.md` for each package
- consumes (deletes) the changeset files

To reproduce the versioning step locally, run `npm run version-packages` on a clean branch. This consumes pending changesets. CI checks the lockfile without writing it using `node scripts/workspace-lock.mjs --check`. The sync only updates existing workspace fields. If dependencies were added or removed, update the lockfile with npm first.

Once that PR merges and CI passes on `master`, `release.yml` looks for a version change and an added or modified `CHANGELOG.md` in the same package. A changelog correction or a single version change alone skips publication. When multiple versions change, a missing changelog update stops the entire release.

### Release day

Before merging **Version Packages**, check the version and changelog for each selected package. Confirm that `Cockatrice/Webatrice` has Actions access to read and publish the selected libraries on GitHub Packages. The workflow reads the registry versions, `latest` and tarball metadata with its token. It stops if those reads fail or if it cannot download and verify a published tarball.

Keep `master` clear of other merges until the release finishes. GitHub signs [a `workflow_run` build](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_run) with the default branch commit at the start of the run. If that differs from the commit CI tested, the release stops before publishing.

The workflow builds fresh copies of both libraries. It packs each new library version once, attests that tarball, publishes it to **GitHub Packages** and checks the downloaded bytes. Sockatrice goes first when both change. If the same release already has an app archive, the workflow checks its attestation and embedded commit before publishing either library. Each library gets a tag at the tested commit and a GitHub Release with its changelog entry.

The private app goes to **GitHub Releases** after any libraries in the same release have succeeded. App-only releases can proceed independently. Deployment remains a separate manual step in `deploy.yml`.

### Recovering a failed release

For an interrupted upload or a delay before a package or attestation becomes readable, wait for it to appear, then choose **Re-run all jobs** on the original Release run. The workflow checks existing downloads against this repository’s `release.yml` attestation for the tested commit. It can finish missing tags, releases or uploads without publishing a version twice or replacing an app archive.

An interrupted app upload can leave a zero-byte `starter` asset. Wait until all uploads stop. Have a maintainer review the asset ID and filename from the error, confirm the tag still points to the tested commit and check that the release is still a draft. Only if that exact asset is still a zero-byte `starter` may the maintainer remove it and rerun the original Release. Keep the release, tag and every other asset. Leave published or ambiguous assets intact.

If the source commits differ, compare the CI head SHA with the Release run SHA. Re-running the same Release cannot change its source. Check which versions are already published and prepare a new version and changelog for the affected packages through the normal version PR. If a tag, archive, attestation or registry version conflicts, investigate the published bytes and commit before proceeding. Keep existing tags and assets intact.

### Deploying and rolling back

1. Run [Deploy](../.github/workflows/deploy.yml) on `master` with `stage` and the exact published app tag. Leave `current_sha` blank. This verifies the archive against the release workflow and tag, then compares the public site with the pinned SSH destination without uploading.
2. Review the target and preview. To apply, repeat the same selection with the **current live commit** from that environment’s preview. If it changed, preview again. The upload leaves unrelated files in place and disables the unused analytics config format on upgrades and rollbacks.
3. Check the staging app. Repeat the preview and apply steps for `prod` with the same tag and production’s own current SHA. Production requires the staging marker and the exact staging index, version and `sw.js` for that release.

**First deployment.** Verify each environment’s `SITE_URL`, SSH host key for port 4924 and separate web root. Keep other writers off the root during deployment. Deploy creates `webatrice-environment.txt` once and checks it over HTTPS and SSH before uploading the app. Never replace a conflicting marker or bypass host verification.

If production returns upstream errors during the first staging deployment, both preview and apply check for SSH account restrictions that would block cleanup. If the check fails, have the host administrator independently verify the staging web root and create the missing marker there with the exact staging URL and a newline.

After a successful check, applying creates one random `webatrice-check-*.txt` file. Staging must serve its exact contents over HTTPS without a redirect. Deploy removes only the file it created, using a checksum and a single-file rsync read. If the run stops or cleanup fails, have the host administrator inspect the exact filename in the run summary before retrying. A preview never creates this file.

**Rollback.** Repeat the same steps with an earlier verified tag. For 5.1.0 through 5.3.0, Deploy adds a small `sw.js` that clears Webatrice caches for its scope and unregisters on the next browser update check. It leaves open tabs in place. Version 5.1.0 disables both analytics configs. If public verification fails, check the destination and caches for the app, worker and both configs before another preview.

## Cross-package coordination

The cascade Changesets runs is **range-aware**:

- **Sockatrice patch** → no downstream auto-bump (datatrice and webatrice ranges still satisfy; consumers transparently get the new sockatrice via npm).
- **Sockatrice minor or major that breaks downstream ranges** → downstream gets bumped automatically. For datatrice (peerDep), the bump level depends on the `onlyUpdatePeerDependentsWhenOutOfRange` flag (set in `config.json`, see below).
- **Datatrice changes** never cascade upstream to sockatrice.

If a single conceptual change spans multiple packages (e.g. a new proto field that you want surfaced in datatrice's `Enriched.*` types AND consumed by webatrice in the same release), **author one changeset that lists all the affected packages**:

```markdown
---
'@cockatrice/sockatrice': minor
'@cockatrice/datatrice': minor
'@cockatrice/webatrice': minor
---

Added <field> to <message>; surfaces in Enriched.X and used by webatrice's <Y> component.
```

This is the canonical pattern for paired releases.

## Why `linked: []` instead of a linked group

Early versions of this config grouped all three packages with `linked: [["@cockatrice/sockatrice", "@cockatrice/datatrice", "@cockatrice/webatrice"]]`. That combined with datatrice's peerDep on sockatrice produced a cascade bug: any `minor` changeset on any package promoted the whole linked group to **major** (via Changesets' `shouldBumpMajor` rule firing during linked propagation).

`linked: []` avoids that. Each package's version reflects only its own changes plus range-breaking upstream changes.

## Why the `onlyUpdatePeerDependentsWhenOutOfRange` flag

Changesets' default `shouldBumpMajor` rule is range-blind: any non-patch bump of a peerDep target promotes the peer-dependent to **major**, regardless of whether the new version still satisfies the dep range. With datatrice peerDepping sockatrice at `^4.0.0`, that means a sockatrice minor (e.g. 4.1.0) would force datatrice to major (5.0.0) — wrong, since `^4.0.0` still satisfies 4.1.0.

Setting `___experimentalUnsafeOptions_WILL_CHANGE_IN_PATCH.onlyUpdatePeerDependentsWhenOutOfRange: true` makes the check range-aware: datatrice only escalates to major when sockatrice's new version actually exits the dep range (i.e. on sockatrice major). This matches the semver policy below.

The flag is "experimental" by name but has been stable since `@changesets/cli@2.6.0` (Aug 2020). The Changesets v4 roadmap ([discussion #1473](https://github.com/changesets/changesets/discussions/1473)) plans to make this behavior the default. `@changesets/cli` is tilde-pinned to `~2.31.1` so minor upgrades require a CHANGELOG review.

**On any `@changesets/cli` minor or major upgrade**, re-verify with `npx changeset status --verbose` that bump levels still match this policy. If the flag becomes default or is renamed, update the config accordingly.

[Dependabot](../.github/dependabot.yml) skips major upgrades of `changesets/action` while this repository uses CLI v2. Before lifting the restriction, migrate the CLI and versioning action together. Check that a standalone Sockatrice major still produces a Datatrice major. CLI 3 can produce a patch in this case, even when the combined release plan looks correct. [Action v2](https://github.com/changesets/action/releases/tag/v2.0.0) requires CLI v3 and changes the token, publish command and output names.

## Semver policy

A `major` bump is required when any of these change:

- `PROTOCOL_VERSION` (Sockatrice)
- The `IWebClientResponse` interface shape (Sockatrice)
- Any exported type or function signature in any package's `exports` map

Other changes (additive exports, internal refactors, bug fixes) are `minor` or `patch`.
