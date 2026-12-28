import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { syncWorkspaceLock } from './workspace-lock.mjs';

const sock = '@cockatrice/sockatrice';
const data = '@cockatrice/datatrice';
const json = value => JSON.stringify(value, null, 2) + '\n';

function fixture() {
  const manifests = {
    sockatrice: { name: sock, version: '4.3.0' },
    datatrice: {
      name: data, version: '4.5.0',
      devDependencies: { [sock]: '^4.3.0' },
      peerDependencies: { [sock]: '^4.0.0' },
    },
    webatrice: {
      name: '@cockatrice/webatrice', version: '5.3.0',
      dependencies: { [data]: '^4.5.0', external: '^1.0.0' },
      optionalDependencies: { [sock]: '^4.3.0' },
    },
  };
  const packages = { '': { version: '0.0.0' }, 'node_modules/external': { version: '1.2.3' } };
  for (const [name, manifest] of Object.entries(manifests)) {
    packages[`packages/${name}`] = structuredClone(manifest);
    packages[`node_modules/${manifest.name}`] = { resolved: `packages/${name}`, link: true };
  }
  return { manifests, lock: { lockfileVersion: 3, packages } };
}

test('copies declared ranges independently and preserves unrelated lockfile bytes', () => {
  const { manifests, lock } = fixture();
  const source = json(lock).replaceAll('\n', '\r\n');
  manifests.sockatrice.version = '5.0.0';
  manifests.datatrice.devDependencies[sock] = '^5.0.0';
  manifests.datatrice.peerDependencies[sock] = '^4.0.0 || ^5.0.0';
  manifests.webatrice.dependencies[data] = '~4.5.0';
  manifests.webatrice.optionalDependencies[sock] = '~5.0.0';
  const expected = source.replace('"4.3.0"', '"5.0.0"').replace('^4.3.0', '^5.0.0')
    .replace('^4.0.0', '^4.0.0 || ^5.0.0').replace('^4.5.0', '~4.5.0').replace('^4.3.0', '~5.0.0');
  assert.equal(syncWorkspaceLock(source, manifests), expected);
  assert.equal(syncWorkspaceLock(expected, manifests), expected);
});

test('rejects unexpected lock structure and missing or malformed fields', () => {
  for (const corrupt of [
    lock => { lock.lockfileVersion = 2; },
    lock => { delete lock.packages['packages/datatrice']; },
    lock => { lock.packages['packages/sockatrice'].name = data; },
    lock => { lock.packages['packages/sockatrice'].version = null; },
    lock => { lock.packages[`node_modules/${data}`].resolved = 'packages/webatrice'; },
    lock => { delete lock.packages[`node_modules/${data}`].link; },
    lock => { delete lock.packages['packages/datatrice'].devDependencies[sock]; },
    lock => { lock.packages['packages/webatrice'].dependencies = []; },
    lock => { lock.packages['packages/datatrice'].peerDependencies[sock] = 123; },
    (_, manifests) => { delete manifests.datatrice.peerDependencies; },
    (_, manifests) => { manifests.webatrice.name = sock; },
  ]) {
    const { manifests, lock } = fixture();
    corrupt(lock, manifests);
    assert.throws(() => syncWorkspaceLock(json(lock), manifests), /Expected|Missing|Invalid/, String(corrupt));
  }
});

test('check detects stale ranges without writing and passes after sync', t => {
  const { manifests, lock } = fixture();
  const cwd = mkdtempSync(join(tmpdir(), 'workspace-lock-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  manifests.datatrice.devDependencies[sock] = '^4.4.0';
  for (const [name, manifest] of Object.entries(manifests)) {
    const dir = join(cwd, 'packages', name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'package.json'), json(manifest));
  }
  const path = join(cwd, 'package-lock.json');
  writeFileSync(path, json(lock));
  const script = fileURLToPath(new URL('./workspace-lock.mjs', import.meta.url));
  const run = mode => execFileSync(process.execPath, [script, mode], { cwd, stdio: 'pipe' });
  assert.throws(() => run('--check'), /Stale workspace/);
  assert.equal(readFileSync(path, 'utf8'), json(lock));
  run('--write');
  run('--check');
  assert.equal(readFileSync(path, 'utf8'), json(lock).replace('^4.3.0', '^4.4.0'));
});

test('Changesets keeps independent versions and range-aware peer bumps on CLI 2', () => {
  const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const config = JSON.parse(read('.changeset/config.json'));
  assert.deepEqual(config.fixed, []);
  assert.deepEqual(config.linked, []);
  assert.equal(config.updateInternalDependencies, 'minor');
  assert.equal(config.___experimentalUnsafeOptions_WILL_CHANGE_IN_PATCH.onlyUpdatePeerDependentsWhenOutOfRange, true);
  assert.match(JSON.parse(read('package.json')).devDependencies['@changesets/cli'], /^~2\.31\.\d+$/);
  assert.match(read('.github/workflows/changesets.yml'), /uses: changesets\/action@[0-9a-f]{40}\s+# v1\./);
});
