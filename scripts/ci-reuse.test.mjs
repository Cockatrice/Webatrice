import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { mergedHead, reusableRun } from './ci-reuse.mjs';

function repo(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'ci-reuse-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', [
    '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args,
  ], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const commit = (file, text) => {
    writeFileSync(join(cwd, file), text);
    git('add', '.');
    git('commit', '-qm', file);
    return git('rev-parse', 'HEAD');
  };
  git('init', '-qb', 'master');
  commit('a', '1');
  return { git, commit };
}

test('an up-to-date merge reuses the branch head', (t) => {
  const { git, commit } = repo(t);
  git('checkout', '-qb', 'pr');
  const head = commit('b', '1');
  git('checkout', '-q', 'master');
  git('merge', '-q', '--no-ff', '--no-edit', 'pr');
  assert.equal(mergedHead(git), head);
});

test('a branch behind master is tested again', (t) => {
  const { git, commit } = repo(t);
  git('checkout', '-qb', 'pr');
  commit('b', '1');
  git('checkout', '-q', 'master');
  commit('c', '1');
  git('merge', '-q', '--no-ff', '--no-edit', 'pr');
  assert.equal(mergedHead(git), null);
});

test('a merge that changed files is tested again', (t) => {
  const { git, commit } = repo(t);
  git('checkout', '-qb', 'pr');
  commit('b', '1');
  git('checkout', '-q', 'master');
  git('merge', '-q', '--no-ff', '--no-edit', 'pr');
  commit('a', 'edited');
  git('reset', '-q', '--soft', 'HEAD~1');
  git('commit', '-q', '--amend', '--no-edit');
  assert.equal(mergedHead(git), null);
});

test('a direct or squashed push is tested again', (t) => {
  const { git, commit } = repo(t);
  commit('b', '1');
  assert.equal(mergedHead(git), null);
});

test('only a passing pull request run of this workflow on that commit counts', () => {
  const good = {
    head_sha: 'abc', event: 'pull_request', path: '.github/workflows/ci.yml', status: 'completed', conclusion: 'success',
  };
  assert.equal(reusableRun([good], 'abc'), good);
  for (const change of [
    { head_sha: 'def' }, { event: 'push' }, { event: 'workflow_dispatch' }, { path: '.github/workflows/other.yml' },
    { path: undefined }, { status: 'in_progress', conclusion: null }, { conclusion: 'failure' }, { conclusion: 'cancelled' },
  ]) {
    assert.equal(reusableRun([{ ...good, ...change }], 'abc'), null, JSON.stringify(change));
  }
  assert.equal(reusableRun([], 'abc'), null);
});
