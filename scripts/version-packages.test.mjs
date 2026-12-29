import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { accessSync, constants, copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const root = join(import.meta.dirname, '..');
const sock = '@cockatrice/sockatrice';
const data = '@cockatrice/datatrice';

function version(t, sockBump, { dataBump, peer = '^4.0.0' } = {}) {
  // npm run prepends every ancestor's node_modules/.bin. Stay under the checkout
  // and keep the fixture's package.json one level below the packages/* workspaces.
  const temp = mkdtempSync(join(root, 'packages/.version-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const cwd = join(temp, 'fixture');
  mkdirSync(cwd);
  const read = path => readFileSync(join(cwd, path), 'utf8');
  const write = (path, value) => writeFileSync(join(cwd, path), JSON.stringify(value, null, 2) + '\n');

  // Run the real npm script against isolated manifests, config and changesets.
  for (const dir of ['scripts', '.changeset']) mkdirSync(join(cwd, dir));
  for (const file of ['package.json', 'scripts/workspace-lock.mjs', '.changeset/config.json']) {
    copyFileSync(join(root, file), join(cwd, file));
  }
  const packages = {};
  for (const manifest of [
    { name: sock, version: '4.3.0' },
    { name: data, version: '7.1.0', peerDependencies: { [sock]: peer }, devDependencies: { [sock]: '^4.3.0' } },
    { name: '@cockatrice/webatrice', version: '5.3.0', private: true, dependencies: { [sock]: '^4.3.0', [data]: '^7.1.0' } },
  ]) {
    const path = 'packages/' + manifest.name.split('/')[1];
    mkdirSync(join(cwd, path), { recursive: true });
    write(path + '/package.json', manifest);
    packages[path] = manifest;
    packages['node_modules/' + manifest.name] = { resolved: path, link: true };
  }
  write('package-lock.json', { lockfileVersion: 3, packages });
  writeFileSync(join(cwd, '.changeset/sock.md'), `---\n'${sock}': ${sockBump}\n---\n\nSockatrice change.\n`);
  if (dataBump) writeFileSync(join(cwd, '.changeset/data.md'), `---\n'${data}': ${dataBump}\n---\n\nDatatrice change.\n`);

  const bin = process.platform === 'win32' ? 'changeset.cmd' : 'changeset';
  accessSync(join(root, 'node_modules/.bin', bin), constants.X_OK);
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  env.npm_config_cache = join(cwd, 'cache');
  const options = { cwd, env, stdio: 'pipe' };
  execFileSync('git', ['init', '--quiet', '--template='], options);
  execFileSync('npm', ['run', '--offline', '--prefix=.', 'version-packages'], { ...options, shell: process.platform === 'win32' });
  execFileSync(process.execPath, ['scripts/workspace-lock.mjs', '--check'], options);
  assert.deepEqual(readdirSync(join(cwd, '.changeset')), ['config.json']);

  const entries = JSON.parse(read('package-lock.json')).packages;
  return ['sockatrice', 'datatrice', 'webatrice'].map(name => {
    const path = 'packages/' + name;
    const manifest = JSON.parse(read(path + '/package.json'));
    assert.deepEqual(entries[path], manifest);
    if (manifest.version !== packages[path].version) {
      assert.equal(read(path + '/CHANGELOG.md').split(/^## /m)[1].split(/\r?\n/)[0], manifest.version);
    }
    return manifest;
  });
}

for (const [bump, expected] of [['patch', '4.3.1'], ['minor', '4.4.0']]) {
  test(`in-range Sockatrice ${bump} leaves both dependents alone`, t => {
    const [s, d, w] = version(t, bump);
    assert.deepEqual([s.version, d.version, w.version], [expected, '7.1.0', '5.3.0']);
    assert.equal(d.peerDependencies[sock], '^4.0.0');
  });
}

for (const dataBump of [undefined, 'patch', 'minor']) {
  const requested = dataBump ? `with a Datatrice ${dataBump}` : 'by itself';
  test(`a Sockatrice major ${requested} requires a Datatrice major`, t => {
    const [s, d, w] = version(t, 'major', { dataBump });
    assert.deepEqual([s.version, d.version, w.version], ['5.0.0', '8.0.0', '5.3.1']);
    assert.equal(d.peerDependencies[sock], '^5.0.0');
    assert.equal(d.devDependencies[sock], '^5.0.0');
    assert.deepEqual(w.dependencies, { [sock]: '^5.0.0', [data]: '^8.0.0' });
  });
}

test('a Sockatrice minor outside a narrower peer range requires a Datatrice major', t => {
  const [s, d, w] = version(t, 'minor', { peer: '~4.3.0' });
  assert.deepEqual([s.version, d.version, w.version], ['4.4.0', '8.0.0', '5.3.1']);
  assert.equal(d.peerDependencies[sock], '~4.4.0');
  assert.equal(w.dependencies[data], '^8.0.0');
});

test('a wider peer accepts a Sockatrice major without a Datatrice release', t => {
  const peer = '^4.0.0 || ^5.0.0';
  const [s, d, w] = version(t, 'major', { peer });
  assert.deepEqual([s.version, d.version, w.version], ['5.0.0', '7.1.0', '5.3.1']);
  assert.equal(d.peerDependencies[sock], peer);
  assert.equal(d.devDependencies[sock], '^5.0.0');
  assert.deepEqual(w.dependencies, { [sock]: '^5.0.0', [data]: '^7.1.0' });
});
