import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { checkPackedLibraries, checkSource, checkVersions, libraryIdentity, run, verifyTag } from './release-checks.mjs';

const repository = 'Cockatrice/Webatrice';
const registry = 'https://npm.pkg.github.com';

function libraryInfo(dir, git) {
  const pkg = JSON.parse(git('show', `HEAD:packages/${dir}/package.json`));
  const identity = libraryIdentity(dir, pkg);
  const [heading, ...body] = git('show', `HEAD:packages/${dir}/CHANGELOG.md`).split(/^## /m)[1]?.split(/\r?\n/) ?? [];
  const notes = body.join('\n').trim();
  if (heading !== identity.version || !notes) throw new Error(`Missing changelog entry for ${identity.tag}`);
  return { ...identity, notes };
}

export function release(phase, env = process.env, execute = run) {
  const git = (...args) => execute('git', ...args);
  checkSource(env, git);
  const { TESTED_SHA: sha, GITHUB_STEP_SUMMARY: summary } = env;
  const selected = JSON.parse(env.RELEASES);
  const gh = (...args) => execute('gh', ...args);
  // Keep registry downloads independent of the install cache and the local publish.
  const npm = (action, ...args) => execute('npm', action, ...args, `--registry=${registry}`,
    `--@cockatrice:registry=${registry}`, `--cache=./${phase}-${action}-cache`);
  const verify = file => gh('attestation', 'verify', file, '--repo', repository,
    '--signer-workflow', `${repository}/.github/workflows/release.yml`, '--source-ref', 'refs/heads/master', '--source-digest', sha);

  function verifyLibrary(file, { name, version, tag }) {
    verify(file);
    const pkg = JSON.parse(execute('tar', '-xOzf', file, 'package/package.json'));
    if (pkg.private || pkg.publishConfig || pkg.name !== name || pkg.version !== version) {
      throw new Error(`Unexpected tarball for ${tag}`);
    }
  }

  // List all pages, including drafts. A failed lookup is never evidence of absence.
  const releases = JSON.parse(gh('api', '--paginate', '--slurp', `repos/${repository}/releases?per_page=100`)).flat();
  function state(tag) {
    const prefix = tag.slice(0, tag.lastIndexOf('@') + 1);
    const related = releases.filter(r => r.tag_name?.startsWith(prefix));
    checkVersions(tag.slice(prefix.length), related.map(r => r.tag_name.slice(prefix.length)));
    const tagged = verifyTag(tag, git);
    const matches = releases.filter(r => r.tag_name === tag);
    const [existing] = matches;
    // GitHub ignores target_commitish when the tag already exists. Check the tag itself.
    if (matches.length > 1 || (existing && (!tagged || existing.prerelease))) throw new Error(`Conflicting release for ${tag}`);
    return { tagged, existing };
  }

  // Preflight mixed releases before publishing any library. Repeat before signing and uploading the app.
  function appState() {
    const { version } = JSON.parse(git('show', 'HEAD:packages/webatrice/package.json'));
    const tag = `@cockatrice/webatrice@${version}`;
    const file = `webatrice-${version}.tar.gz`;
    const { tagged, existing } = state(tag);
    const archives = existing?.assets.filter(a => /^webatrice-.*\.tar\.gz$/.test(a.name)) ?? [];
    const [asset] = archives;
    if (archives.length > 1 || (asset && asset.name !== file)) throw new Error(`Conflicting archives for ${tag}`);
    if (asset) {
      if (existing.draft === true && asset.state === 'starter' && asset.size === 0 && Number.isSafeInteger(asset.id)) {
        throw new Error(`Draft ${tag} has a zero-byte starter asset ${asset.id} (${file}). Wait until uploads stop. ` +
          `After review, confirm the tag still points to ${sha} and only remove this asset if it is still an empty draft starter. ` +
          'Keep the tag and release. Re-run all jobs on the original Release run.');
      }
      if (asset.state !== 'uploaded' || !Number.isSafeInteger(asset.size) || asset.size <= 0) {
        throw new Error(`Incomplete or unknown asset ${file} for ${tag}. Leave it intact and investigate.`);
      }
    }
    return { tag, file, tagged, existing, asset };
  }

  function verifyApp({ tag, file, asset }, directory) {
    const archive = asset ? `${directory}/${file}` : file;
    if (asset) {
      // Builds can differ between attempts. Check the original bytes and leave them in place.
      gh('release', 'download', tag, '--pattern', file, '--dir', directory);
    }
    verify(archive);
    if (execute('tar', '-xOzf', archive, 'build/version.txt') !== sha) throw new Error(`Wrong build for ${tag}`);
  }

  const app = selected.webatriceReleased === 'true' && appState();
  // Recheck immediately before publication, even if the earlier pack step passed.
  if (app?.asset && (phase === 'pack' || phase === 'publish')) verifyApp(app, `${phase}-app`);
  if (phase === 'archive' && app) {
    if (!app.asset) {
      execute('tar', '-czf', app.file, '-C', 'packages/webatrice', 'build');
      console.log(`archive=${app.file}`);
    }
    return;
  }

  if (phase === 'app' && app) {
    const { tag, file, tagged, existing, asset } = app;
    verifyApp(app, 'download');
    if (!asset) {
      if (!tagged) gh('api', `repos/${repository}/git/refs`, '-f', `ref=refs/tags/${tag}`, '-f', `sha=${sha}`);
      if (!existing) gh('release', 'create', tag, '--verify-tag', '--target', sha, '--title', tag, '--generate-notes', '--draft');
      gh('release', 'upload', tag, file);
    }
    if (!verifyTag(tag, git)) throw new Error(`Missing tag ${tag}`);
    if (!existing || existing.draft) gh('release', 'edit', tag, '--draft=false', '--target', sha);
    appendFileSync(summary, `### Released app\n\n- ${tag} ([release](https://github.com/${repository}/releases/tag/${tag}))\n- Commit: ${sha}\n`);
    return;
  }

  const packages = ['sockatrice', 'datatrice'].filter(dir => selected[`${dir}Released`] === 'true').map(dir => libraryInfo(dir, git));
  if (!packages.length || !['pack', 'publish'].includes(phase)) throw new Error('Expected pack, publish, archive or app for detected packages');

  // Both libraries are established. Require a successful version list, even on retries.
  function isPublished(name, version) {
    const fields = ['name', 'version', 'versions', 'dist-tags', 'dist'];
    const response = JSON.parse(npm('view', name, ...fields, '--json', '--prefer-online'));
    // npm 12 wraps even a single result in an array.
    const [result, ...extra] = Array.isArray(response) ? response : [response];
    if (extra.length || result?.name !== name || Object.keys(result).some(key => !fields.includes(key))) {
      throw new Error(`Expected one registry result for ${name}`);
    }
    const { versions } = result;
    const latest = result['dist-tags']?.latest;
    if (!Array.isArray(versions) || !versions.includes(latest)) throw new Error(`Missing versions or latest for ${name}`);
    if (result.version !== latest || !versions.every(v => typeof v === 'string') || new Set(versions).size !== versions.length) {
      throw new Error(`Inconsistent registry versions for ${name}`);
    }
    const tarball = result.dist?.tarball;
    // URL.canParse alone accepts shorthand like https:pkg and repairs extra slashes.
    if (typeof tarball !== 'string' || !/^https?:\/\/[^/]/i.test(tarball) || /[\s\\]/.test(tarball) || !URL.canParse(tarball)) {
      throw new Error(`Missing or invalid registry tarball metadata for ${name}@${latest}`);
    }
    checkVersions(version, versions);
    checkVersions(latest, versions.filter(v => !v.includes('-')));
    return versions.includes(version);
  }

  for (const pkg of packages) {
    const { name, version, tag } = pkg;
    pkg.published = isPublished(name, version);
    const { tagged, existing } = state(tag);
    if ((!pkg.published && tagged) || existing?.draft) throw new Error(`Inconsistent publication for ${tag}`);
    pkg.tagged = tagged;
    pkg.released = Boolean(existing);
  }

  if (phase === 'pack') {
    mkdirSync('attest');
    for (const pkg of packages) {
      if (pkg.published) continue;
      const packed = JSON.parse(npm('pack', '-w', pkg.name, '--ignore-scripts', '--json', '--pack-destination', 'attest'));
      checkPackedLibraries(packed, [pkg]);
    }
    if (packages.some(pkg => !pkg.published)) console.log('attest=true');
    return;
  }

  mkdirSync('download');
  function download(pkg) {
    npm('pack', pkg.tag, '--ignore-scripts', '--prefer-online', '--pack-destination', 'download');
    verifyLibrary(`download/${pkg.file}`, pkg);
  }

  // Check all existing bytes before any publication, including after a lost response.
  for (const pkg of packages) {
    if (pkg.published) download(pkg);
    else verifyLibrary(`./attest/${pkg.file}`, pkg);
  }

  appendFileSync(summary, '### Published libraries\n\n');
  for (const pkg of packages) {
    const { published, tagged, released, tag, file, notes, name, version } = pkg;
    if (!published) {
      // Without ./ npm can interpret this as a GitHub owner/repository shorthand.
      const local = `./attest/${file}`;
      npm('publish', local, '--ignore-scripts', '--access=public');
      if (!isPublished(name, version)) throw new Error(`Registry does not yet list ${tag}`);
      download(pkg);
      if (!readFileSync(local).equals(readFileSync(`download/${file}`))) throw new Error(`Mismatched registry tarball for ${tag}`);
    }
    if (!tagged) {
      git('-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com',
        'tag', '-m', tag, tag, sha);
      git('push', 'origin', `refs/tags/${tag}`);
    }
    if (!verifyTag(tag, git)) throw new Error(`Missing tag ${tag}`);
    if (!released) gh('release', 'create', tag, '--target', sha, '--verify-tag', '--title', tag, '--notes', notes);
    appendFileSync(summary, `- ${tag}\n`);
  }
}

if (import.meta.main) release(process.argv[2]);
