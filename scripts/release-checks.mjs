import { execFileSync } from 'node:child_process';

export function run(command, ...args) {
  return execFileSync(command, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }).trim();
}

const git = (...args) => run('git', ...args);

export function libraryIdentity(dir, pkg) {
  const { name, version } = pkg;
  if (pkg.private || pkg.publishConfig || name !== `@cockatrice/${dir}` || typeof version !== 'string' || !version) {
    throw new Error(`Unexpected package in ${dir}`);
  }
  return { name, version, tag: `${name}@${version}`, file: `cockatrice-${dir}-${version}.tgz` };
}

// npm 11 lists tarballs. npm 12 keys workspace results by package name.
// Validate the entire set before using any paths, independent of result order.
export function checkPackedLibraries(packed, expected) {
  const entries = Array.isArray(packed) ? packed.map(item => [item?.name, item]) : Object.entries(packed ?? {});
  const byName = new Map(entries);
  if (entries.length !== expected.length || byName.size !== expected.length) {
    throw new Error(`Expected one tarball each for ${expected.map(pkg => pkg.name).join(', ')}`);
  }
  for (const { name, version, tag, file } of expected) {
    const item = byName.get(name);
    if (item?.name !== name || item.version !== version || item.id !== tag || item.filename !== file) {
      throw new Error(`Unexpected tarball for ${tag}`);
    }
  }
}

export function checkSource({ TESTED_SHA, GITHUB_SHA }, readGit = git) {
  // workflow_run signs with the default branch SHA, which can advance during CI.
  if (TESTED_SHA !== GITHUB_SHA || TESTED_SHA !== readGit('rev-parse', 'HEAD')) {
    throw new Error(`Tested commit ${TESTED_SHA} must match checkout and provenance source ${GITHUB_SHA}`);
  }
}

const stable = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

// Releases here are stable. Older prereleases (including an RC of the target) are safe.
export function checkVersions(version, versions) {
  if (!stable.test(version)) throw new Error(`Expected a stable release, got ${version}`);
  for (const prior of versions) {
    const core = prior.replace(/-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*(?:\+[0-9A-Za-z.-]+)?$/, '');
    if (!stable.test(core) || core.localeCompare(version, 'en', { numeric: true }) > 0) {
      throw new Error(`Unexpected or newer version ${prior} for release ${version}`);
    }
  }
}

function version(ref, dir) {
  const { version } = JSON.parse(git('show', `${ref}:${dir}/package.json`));
  if (!version || typeof version !== 'string') throw new Error(`Missing version in ${ref}:${dir}/package.json`);
  return version;
}

function detect() {
  const changed = git('diff', '--no-renames', '--name-only', '--diff-filter=AM', 'HEAD^1', 'HEAD', '--',
    'packages/*/package.json', 'packages/*/CHANGELOG.md').split('\n');
  const bumps = [];
  for (const name of ['sockatrice', 'datatrice', 'webatrice']) {
    const dir = `packages/${name}`;
    if (!changed.includes(`${dir}/package.json`)) continue;
    const before = version('HEAD^1', dir);
    const after = version('HEAD', dir);
    if (before !== after) bumps.push({ name, before, after });
  }
  const missing = bumps.filter(({ name }) => !changed.includes(`packages/${name}/CHANGELOG.md`));
  // A standalone manifest edit is not a release. Never publish a subset of a coordinated bump.
  if (missing.length && bumps.length > 1) throw new Error(`Missing changelog for ${missing.map(b => b.name).join(', ')}`);
  if (!bumps.length || missing.length) return;
  checkSource(process.env);
  for (const { before, after } of bumps) checkVersions(after, [before]);
  for (const { name } of bumps) console.log(`${name}Released=true`);
}

export function verifyTag(tag, readGit = git) {
  const prefix = `refs/tags/${tag.slice(0, tag.lastIndexOf('@') + 1)}`;
  const ref = `refs/tags/${tag}`;
  const remote = readGit('ls-remote', '--tags', 'origin', `${prefix}*`);
  const refs = new Map(remote.split('\n').map(line => line.split('\t').reverse()));
  const versions = [...refs.keys()].filter(key => key.startsWith(prefix) && !key.endsWith('^{}')).map(key => key.slice(prefix.length));
  checkVersions(ref.slice(prefix.length), versions);
  const target = refs.get(`${ref}^{}`) ?? refs.get(ref);
  if (!target) return false;
  if (target !== readGit('rev-parse', 'HEAD')) throw new Error(`Release tag ${tag} does not match the tested commit`);
  return true;
}

if (import.meta.main) {
  const [command, tag] = process.argv.slice(2);
  if (command === 'detect') detect();
  else if (command === 'verify-tag' && tag) verifyTag(tag);
  else throw new Error('Expected detect or verify-tag <tag>');
}
