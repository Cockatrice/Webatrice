import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkPackedLibraries, libraryIdentity } from './release-checks.mjs';
import { release } from './release.mjs';

const script = fileURLToPath(new URL('./release-checks.mjs', import.meta.url));

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'webatrice-release-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  env.GIT_CONFIG_GLOBAL = join(cwd, 'empty');
  env.GIT_CONFIG_NOSYSTEM = '1';
  const options = { cwd, env, encoding: 'utf8', stdio: 'pipe' };
  const git = (...args) => execFileSync('git', args, options);
  const run = (...args) => execFileSync(process.execPath, [script, ...args], options).trim();
  git('init', '-q');
  git('config', 'user.name', 'Fixture');
  git('config', 'user.email', 'test@example.invalid');
  function writePackage(name, version, changelog) {
    const dir = join(cwd, 'packages', name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ version }));
    const log = join(dir, 'CHANGELOG.md');
    if (changelog) writeFileSync(log, changelog);
    else rmSync(log, { force: true });
  }
  function commit(version, changelog) {
    writePackage('webatrice', version, changelog);
    git('add', 'packages');
    git('commit', '-qm', version);
    env.TESTED_SHA = env.GITHUB_SHA = git('rev-parse', 'HEAD').trim();
  }
  return { git, run, commit, env, writePackage };
}

test('release requires a changed version and an added or modified changelog', t => {
  const { commit, run } = fixture(t);
  commit('1.0.0', 'First release');
  commit('1.0.0', 'Corrected text');
  assert.equal(run('detect'), '');
  commit('1.0.1', 'Corrected text');
  assert.equal(run('detect'), '');
  commit('1.0.2');
  assert.equal(run('detect'), '');
  commit('1.1.0', 'Added changelog');
  assert.equal(run('detect'), 'webatriceReleased=true');
  commit('1.2.0', 'Added feature');
  assert.equal(run('detect'), 'webatriceReleased=true');
});

test('a missing changelog blocks the entire coordinated version bump before any outputs', t => {
  const { writePackage, commit, run } = fixture(t);
  writePackage('sockatrice', '4.3.0', 'Previous');
  writePackage('datatrice', '4.5.0', 'Previous');
  commit('5.3.0', 'Previous');

  writePackage('sockatrice', '5.0.0', 'Previous');
  writePackage('datatrice', '5.0.0', 'Requires Sockatrice 5');
  commit('5.4.0', 'Update both libraries');
  assert.throws(() => run('detect'), error => {
    assert.match(error.message, /Missing changelog for sockatrice/);
    assert.equal(error.stdout, '');
    return true;
  });

  writePackage('sockatrice', '5.0.1', 'Fix');
  writePackage('datatrice', '5.0.1', 'Fix');
  commit('5.4.1', 'Fix');
  assert.equal(run('detect'), 'sockatriceReleased=true\ndatatriceReleased=true\nwebatriceReleased=true');
});

test('only missing tags and same-commit retries are safe, including annotated tags', t => {
  const { git, commit, run } = fixture(t);
  const tag = '@cockatrice/webatrice@1.0.0';
  const annotated = '@cockatrice/sockatrice@1.0.0';
  commit('1.0.0', 'First release');
  assert.throws(() => run('verify-tag', tag));
  git('remote', 'add', 'origin', '.');
  run('verify-tag', tag);
  git('tag', tag);
  git('tag', '-a', '-m', 'Annotated', annotated);
  run('verify-tag', tag);
  run('verify-tag', annotated);
  commit('1.0.0', 'Corrected text');
  assert.throws(() => run('verify-tag', tag), /does not match/);
  assert.throws(() => run('verify-tag', annotated), /does not match/);
});

test('only a detected release requires the workflow source and checkout to match CI', t => {
  const { commit, env, run } = fixture(t);
  commit('1.0.0', 'First release');
  commit('1.0.0', 'Correction');
  env.GITHUB_SHA = 'different';
  assert.equal(run('detect'), '');
  commit('1.0.1', 'Release');
  env.GITHUB_SHA = 'different';
  assert.throws(() => run('detect'), /provenance source/);
  env.TESTED_SHA = 'different';
  assert.throws(() => run('detect'), /provenance source/);
  commit('0.9.0', 'Rollback');
  assert.throws(() => run('detect'), /newer version/);
});

const sock = '@cockatrice/sockatrice';
const data = '@cockatrice/datatrice';
const app = '@cockatrice/webatrice';
const tag = name => `${name}@1.0.0`;
const file = name => `${name.slice(1).replace('/', '-')}-1.0.0.tgz`;
const tarball = name => ({ name, version: '1.0.0', id: tag(name), filename: file(name) });

test('workspace packs require both exact libraries once, in either npm format and any order', () => {
  const expected = ['sockatrice', 'datatrice'].map(dir =>
    libraryIdentity(dir, { name: `@cockatrice/${dir}`, version: '1.0.0' }));
  const a = tarball(sock);
  const b = tarball(data);
  checkPackedLibraries([b, a], expected);
  checkPackedLibraries({ [data]: b, [sock]: a }, expected);
  for (const packed of [
    null, {}, [], [a], [a, a], [a, null], [a, b, b], [a, tarball(app)],
    { [sock]: a }, { [sock]: a, [data]: b, [app]: tarball(app) },
    { [sock]: b, [data]: a }, { [sock]: a, [app]: b }, { [sock]: a, [data]: null },
  ]) assert.throws(() => checkPackedLibraries(packed, expected), /tarball/);
});

// No remote commands. Keep simulated registry, tags and releases across clean runner attempts.
function publication(t, selected = { sockatriceReleased: 'true', datatriceReleased: 'true' }) {
  const root = mkdtempSync(join(tmpdir(), 'webatrice-publish-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const env = { TESTED_SHA: 'tested', GITHUB_SHA: 'tested', RELEASES: JSON.stringify(selected), GITHUB_STEP_SUMMARY: 'summary' };
  const versions = { [sock]: ['0.9.0'], [data]: ['0.9.0'] };
  const tags = new Set();
  const releases = [];
  const calls = [];
  const state = { versions, releases, tags, calls, env, view: result => result, pack: result => [result] };
  function execute(cmd, ...args) {
    calls.push([cmd, ...args].join(' '));
    const [action, arg, name] = args;
    if (cmd === 'git') {
      if (action === 'rev-parse') return 'tested';
      if (action === 'show') return arg.endsWith('CHANGELOG.md') ? '## 1.0.0\n\nNotes\n## 0.9.0\nOlder'
        : JSON.stringify({ name: `@cockatrice/${arg.split('/')[1]}`, version: '1.0.0' });
      if (action === 'ls-remote') return [...tags].filter(t => args[3] === `refs/tags/${t.slice(0, t.lastIndexOf('@') + 1)}*`)
        .map(t => `tested\trefs/tags/${t}`).join('\n');
      if (action === '-c') return;
      if (action === 'push') return tags.add(name.slice('refs/tags/'.length));
    }
    if (cmd === 'npm') {
      assert.ok(args.includes('--@cockatrice:registry=https://npm.pkg.github.com'));
      if (action === 'view' && state.registryError) throw state.registryError;
      if (action === 'view') {
        for (const field of ['name', 'version', 'versions', 'dist-tags', 'dist', '--json']) assert.ok(args.includes(field));
        const latest = state.latest ?? versions[arg][versions[arg].length - 1];
        return JSON.stringify(state.view({
          name: arg, version: latest, versions: versions[arg], 'dist-tags': { latest },
          dist: state.dist ?? { tarball: 'https://npm.pkg.github.com/download/example' },
        }));
      }
      assert.ok(args.includes('--ignore-scripts'));
      if (action === 'pack' && arg === '-w') {
        writeFileSync(`attest/${file(name)}`, name);
        return JSON.stringify(state.pack(tarball(name)));
      }
      if (action === 'pack') {
        const pkg = arg.split('@1.0.0')[0];
        if (state.unreadable === pkg) throw new Error('registry tarball unavailable');
        return writeFileSync(`download/${file(pkg)}`, state.remote ?? pkg);
      }
      if (action === 'publish') {
        const pkg = [sock, data].find(p => arg === `./attest/${file(p)}`);
        versions[pkg].push('1.0.0');
        if (state.lost === pkg) throw new Error('lost publish response');
        return;
      }
    }
    if (cmd === 'tar') {
      if (name === 'build/version.txt') return state.build ?? 'tested';
      return JSON.stringify(state.manifest ?? { name: arg.includes('sockatrice') ? sock : data, version: '1.0.0' });
    }
    if (cmd === 'gh') {
      if (action === 'api' && arg === '--paginate') return JSON.stringify([[], releases]);
      if (action === 'api') return tags.add(tag(app));
      if (action === 'attestation') {
        assert.ok(args.includes('Cockatrice/Webatrice/.github/workflows/release.yml'));
        assert.equal(args[args.indexOf('--source-digest') + 1], 'tested');
        if (state.untrusted === name) throw new Error('invalid attestation');
        return;
      }
      if (arg === 'create') return releases.push({
        tag_name: name, target_commitish: args[args.indexOf('--target') + 1], draft: args.includes('--draft'), assets: [],
      });
      if (arg === 'upload') {
        assert.ok(!args.includes('--clobber'));
        releases[0].assets.push({ id: 17, name: args[3], state: 'uploaded', size: 123 });
        if (state.lost === app) throw new Error('lost upload response');
        return;
      }
      if (arg === 'download') return;
      if (arg === 'edit') return releases[0].draft = false;
    }
    assert.fail(`Unexpected command ${calls.at(-1)}`);
  }
  state.attempt = (...phases) => {
    const previous = process.cwd();
    process.chdir(mkdtempSync(join(root, 'runner-')));
    try {
      for (const phase of phases) release(phase, env, execute);
    } finally {
      process.chdir(previous);
    }
  };
  return state;
}

test('npm 12 registry arrays and keyed packs support publication and read-only retries', t => {
  const state = publication(t);
  state.view = result => [result];
  state.pack = result => ({ [result.name]: result });
  state.attempt('pack', 'publish');
  assert.deepEqual(state.releases.map(r => r.tag_name), [tag(sock), tag(data)]);
  state.calls.length = 0;
  state.attempt('pack', 'publish');
  assert.ok(!state.calls.some(c => /npm (publish|pack -w)|git push|gh release create/.test(c)));
});

test('ambiguous or malformed registry results stop both libraries before packing or publishing', t => {
  const state = publication(t);
  for (const view of [
    () => null, () => [], () => [null], r => [r, r], r => ({ ...r, [data]: r }),
    r => ({ ...r, name: data }), r => [{ ...r, name: undefined }], r => [{ ...r, version: '1.0.0' }],
    r => [{ ...r, versions: [r.version, null] }], r => ({ ...r, versions: [r.version, r.version] }),
    r => [{ ...r, dist: { tarball: ' ' } }],
  ]) {
    state.view = view;
    assert.throws(() => state.attempt('pack', 'publish'), /registry result|Inconsistent registry versions|registry tarball metadata/);
  }
  assert.ok(!state.calls.some(c => /npm (pack|publish)|git push|gh release create/.test(c)));
});

for (const npm of [11, 12]) {
  test(`npm ${npm} checks both registry tarball URLs before packing or publishing either library`, t => {
    const state = publication(t);
    if (npm === 12) state.pack = result => ({ [result.name]: result });
    let location;
    state.view = result => {
      result.dist.tarball = result.name === sock ? 'http://localhost:8080/pkg.tgz' : location;
      return npm === 12 ? [result] : result;
    };
    for (location of [
      'not-a-url', '/pkg.tgz', 'file:///pkg.tgz', 'https:pkg', 'https:///pkg.tgz',
      'https://bad host/pkg.tgz', 'https://example.org:99999/pkg.tgz', 'https://example.org\\pkg.tgz',
    ]) {
      for (const phase of ['pack', 'publish']) {
        assert.throws(() => state.attempt(phase), /registry tarball metadata for @cockatrice\/datatrice/);
      }
    }
    assert.ok(!state.calls.some(c => /npm (pack|publish)|git push|gh release create/.test(c)));

    location = 'https://cdn.example.org/path%20to/pkg.tgz?signature=a%2Bb%3D&expires=123';
    state.attempt('pack', 'publish');
    assert.deepEqual(state.releases.map(r => r.tag_name), [tag(sock), tag(data)]);
  });
}

test('single-library packs reject extra results, mismatched keys and inconsistent identities', t => {
  const state = publication(t, { sockatriceReleased: 'true' });
  const a = tarball(sock);
  for (const packed of [
    null, [], [a, a], { [sock]: a, [data]: tarball(data) }, { [data]: a }, a,
    [{ ...a, name: data }], [{ ...a, version: '0.9.0' }], { [sock]: { ...a, id: tag(data) } },
    { [sock]: { ...a, filename: '../other.tgz' } },
  ]) {
    state.pack = () => packed;
    assert.throws(() => state.attempt('pack', 'publish'), /tarball/);
  }
  assert.ok(!state.calls.some(c => /npm publish|git push|gh release create/.test(c)));
});

test('verified tarball manifests must match both identity fields without coercion', t => {
  const state = publication(t, { sockatriceReleased: 'true' });
  state.manifest = { name: [sock], version: '1.0.0' };
  assert.throws(() => state.attempt('pack', 'publish'), /Unexpected tarball/);
  state.versions[sock].push('1.0.0');
  state.manifest = { name: sock, version: ['1.0.0'] };
  assert.throws(() => state.attempt('pack', 'publish'), /Unexpected tarball/);
  assert.ok(!state.calls.some(c => /npm publish|git push|gh release create/.test(c)));
});

test('recover a partial publication with a lost response, then make a complete retry read-only', t => {
  const state = publication(t);
  const { attempt, calls, releases } = state;
  state.lost = sock;
  assert.throws(() => attempt('pack', 'publish'), /lost publish/);
  assert.equal(releases.length, 0);
  attempt('pack', 'publish');
  assert.deepEqual(calls.filter(c => c.startsWith('npm publish')).map(c => c.split(' ')[2]), [sock, data].map(p => `./attest/${file(p)}`));
  assert.deepEqual(releases.map(r => r.tag_name), [tag(sock), tag(data)]);
  assert.ok(calls.some(c => c.includes('gh attestation verify download/' + file(sock))));
  assert.equal(calls.filter(c => c.startsWith('npm pack -w ' + sock)).length, 1);
  assert.ok(calls.some(c => c.endsWith('--notes Notes')));
  calls.length = 0;
  attempt('pack', 'publish');
  assert.ok(!calls.some(c => /npm (publish|pack -w)|git push|gh release create/.test(c)));
});

test('registry uncertainty, newer versions, unsigned bytes and byte mismatches stop publication', t => {
  const state = publication(t, { sockatriceReleased: 'true', webatriceReleased: 'true' });
  const { calls, attempt, versions } = state;
  state.registryError = new Error('registry unavailable');
  assert.throws(() => attempt('pack'), /registry unavailable/);
  state.registryError = null;
  state.dist = {};
  assert.throws(() => attempt('pack'), /registry tarball metadata/);
  state.dist = null;
  versions[sock] = {};
  assert.throws(() => attempt('pack'), /Missing versions/);
  versions[sock] = ['1.10.0'];
  assert.throws(() => attempt('pack'), /newer version/);
  versions[sock] = ['0.8.0', '0.9.0'];
  state.latest = '0.8.0';
  assert.throws(() => attempt('pack'), /newer version/);
  state.latest = undefined;
  versions[sock] = ['0.5.0-beta.3+test.2', '1.0.0-rc.1', '1.0.0'];
  state.untrusted = `download/${file(sock)}`;
  assert.throws(() => attempt('pack', 'publish'), /invalid attestation/);
  versions[sock] = ['0.9.0'];
  state.untrusted = `./attest/${file(sock)}`;
  assert.throws(() => attempt('pack', 'publish'), /invalid attestation/);
  assert.ok(!calls.some(c => c.startsWith('npm publish')));
  state.untrusted = null;
  state.remote = 'unexpected bytes';
  assert.throws(() => attempt('pack', 'publish'), /Mismatched registry/);
  assert.ok(!calls.some(c => /git push|gh release create|npm .*(datatrice|webatrice)/.test(c)));
});

test('resume a draft and verify its original app archive without replacing it', t => {
  const state = publication(t, { webatriceReleased: 'true' });
  const { attempt, calls, releases } = state;
  state.lost = app;
  assert.throws(() => attempt('archive', 'app'), /lost upload/);
  assert.ok(releases[0].draft);
  state.tags.clear();
  assert.throws(() => attempt('app'), /Conflicting release/);
  state.tags.add(tag(app));
  releases[0].target_commitish = 'master';
  attempt('archive', 'app');
  assert.equal(releases[0].draft, false);
  attempt('app');
  assert.equal(calls.filter(c => c.startsWith('tar -czf webatrice-1.0.0.tar.gz')).length, 1);
  assert.equal(calls.filter(c => c.startsWith('gh release upload')).length, 1);
  assert.equal(calls.filter(c => c.startsWith('gh release edit')).length, 1);
  assert.ok(calls.some(c => c.includes('gh attestation verify download/webatrice-1.0.0.tar.gz')));
  state.build = 'unrelated';
  assert.throws(() => attempt('app'), /Wrong build/);
  releases[0].assets.push({ name: 'webatrice-old.tar.gz' });
  assert.throws(() => attempt('app'), /Conflicting archives/);
});

test('mixed releases verify the existing app before library writes and retry without replacing it', t => {
  const state = publication(t, { sockatriceReleased: 'true', datatriceReleased: 'true', webatriceReleased: 'true' });
  const { attempt, calls, tags, releases } = state;
  tags.add(tag(app));
  const name = 'webatrice-1.0.0.tar.gz';
  releases.push({ tag_name: tag(app), draft: false, assets: [{ name, state: 'uploaded', size: 123 }] });
  const writes = () => calls.filter(c => /npm publish|git push|gh release (create|upload|edit)|gh api repos/.test(c));

  state.untrusted = `pack-app/${name}`;
  assert.throws(() => attempt('pack', 'publish'), /invalid attestation/);
  state.untrusted = `publish-app/${name}`;
  assert.throws(() => attempt('pack', 'publish'), /invalid attestation/);
  state.untrusted = null;
  state.build = 'unrelated';
  assert.throws(() => attempt('pack', 'publish'), /Wrong build/);
  assert.deepEqual(writes(), []);

  state.build = 'tested';
  attempt('pack', 'publish', 'archive', 'app');
  assert.equal(writes().filter(c => c.startsWith('npm publish')).length, 2);
  assert.ok(!writes().some(c => c.includes(tag(app))));
  calls.length = 0;
  attempt('pack', 'publish', 'archive', 'app');
  assert.deepEqual(writes(), []);
  assert.ok(calls.includes(`tar -xOzf publish-app/${name} build/version.txt`));
});

test('verify an already published sibling before publishing or tagging anything', t => {
  const state = publication(t);
  state.versions[data].push('1.0.0');
  state.untrusted = `download/${file(data)}`;
  assert.throws(() => state.attempt('pack', 'publish'), /invalid attestation/);
  assert.ok(!state.calls.some(c => /npm publish|git push|gh release create/.test(c)));
});

test('a stalled draft upload identifies only the empty starter and never changes remote state', t => {
  const { attempt, calls, releases, tags } = publication(t, { sockatriceReleased: 'true', webatriceReleased: 'true' });
  tags.add(tag(app));
  const asset = { id: 29, name: 'webatrice-1.0.0.tar.gz', state: 'starter', size: 0 };
  releases.push({ tag_name: tag(app), draft: true, assets: [asset] });
  for (const phase of ['pack', 'publish', 'archive', 'app']) {
    assert.throws(() => attempt(phase), /zero-byte starter asset 29 .*webatrice-1.0.0.tar.gz.*After review.*Re-run all jobs/);
  }
  releases[0].draft = false;
  assert.throws(() => attempt('app'), /Leave it intact/);
  releases[0].draft = true;
  asset.size = 123;
  assert.throws(() => attempt('app'), /Leave it intact/);
  asset.state = 'uploaded';
  asset.size = 0;
  assert.throws(() => attempt('app'), /Leave it intact/);
  assert.ok(calls.every(c => /^(git (show|rev-parse|ls-remote)|gh api --paginate)/.test(c)));

  // Simulate reviewed removal outside the workflow.
  releases[0].assets = [];
  attempt('archive', 'app');
  assert.equal(releases[0].draft, false);
  assert.equal(releases[0].assets[0].state, 'uploaded');
  assert.ok(!calls.some(c => /delete|--clobber|--force/.test(c)));
});

test('unavailable package bytes stop tags and later packages, then resume by verifying the download', t => {
  const state = publication(t);
  state.unreadable = sock;
  assert.throws(() => state.attempt('pack', 'publish'), /registry tarball unavailable/);
  assert.equal(state.tags.size, 0);
  assert.equal(state.releases.length, 0);
  assert.deepEqual(state.versions[data], ['0.9.0']);
  state.unreadable = null;
  state.attempt('pack', 'publish');
  assert.equal(state.calls.filter(c => c.startsWith(`npm publish ./attest/${file(sock)}`)).length, 1);
  assert.deepEqual(state.releases.map(r => r.tag_name), [tag(sock), tag(data)]);
});
