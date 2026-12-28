import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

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
  function commit(version, changelog) {
    const dir = join(cwd, 'packages', 'webatrice');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ version }));
    const log = join(dir, 'CHANGELOG.md');
    if (changelog) writeFileSync(log, changelog);
    else rmSync(log, { force: true });
    git('add', 'packages');
    git('commit', '-qm', version);
  }
  return { git, run, commit };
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

test('only missing tags and same-commit retries are safe, including annotated tags', t => {
  const { git, commit, run } = fixture(t);
  const tag = '@cockatrice/webatrice@1.0.0';
  commit('1.0.0', 'First release');
  assert.throws(() => run('verify-tag', tag));
  git('remote', 'add', 'origin', '.');
  run('verify-tag', tag);
  git('tag', tag);
  git('tag', '-a', '-m', 'Annotated', tag + '-annotated');
  run('verify-tag', tag);
  run('verify-tag', tag + '-annotated');
  commit('1.0.0', 'Corrected text');
  assert.throws(() => run('verify-tag', tag), /does not match/);
  assert.throws(() => run('verify-tag', tag + '-annotated'), /does not match/);
});
