import assert from 'node:assert/strict';
import test from 'node:test';
import { routeChanges } from './ci-changes.mjs';

const docs = { appGate: false, datatriceGate: false, sockatriceGate: false, changesetTouched: false };
const app = { ...docs, appGate: true };
const data = { ...app, datatriceGate: true };
const full = { ...data, sockatriceGate: true };

test('documentation alone keeps only the always-on checks', () => {
  for (const path of ['README.md', 'docs/a.md', '.github/instructions/app.md', 'packages/datatrice/README.md']) {
    assert.deepEqual(routeChanges(`M\0${path}\0`), docs, path);
  }
});

test('validate changeset additions and edits, including metadata-only PRs', () => {
  for (const status of ['A', 'M']) {
    assert.deepEqual(routeChanges(`${status}\0.changeset/fix.md\0`), { ...docs, changesetTouched: true });
  }
  assert.deepEqual(routeChanges('D\0.changeset/fix.md\0M\0.changeset/README.md\0'), docs);
  assert.deepEqual(routeChanges('M\0package.json\0A\0.changeset/fix.md\0'), { ...full, changesetTouched: true });
});

test('run each changed package and its consumers, even on deletions and mixed PRs', () => {
  assert.deepEqual(routeChanges('M\0packages/webatrice/src/App.tsx\0M\0README.md\0'), app);
  assert.deepEqual(routeChanges('M\0packages/webatrice/public/guide.md\0'), app);
  assert.deepEqual(routeChanges('D\0packages/datatrice/src/state.ts\0M\0packages/webatrice/a.ts\0'), data);
  assert.deepEqual(routeChanges('M\0packages/sockatrice/file\nname.ts\0'), full);
});

test('both sides of a rename count with git diff --no-renames', () => {
  assert.deepEqual(routeChanges('A\0docs/new.md\0D\0packages/sockatrice/old.ts\0'), full);
  assert.deepEqual(routeChanges('D\0docs/old.md\0A\0packages/datatrice/new.ts\0'), data);
});

test('release, shared, server and unknown inputs keep the full suite', () => {
  for (const path of [
    'packages/webatrice/CHANGELOG.md', 'packages/datatrice/CHANGELOG.md', 'package-lock.json',
    '.github/workflows/ci.yml', '.changeset/config.json', 'vendor/cockatrice', '.env.e2e',
    'docker/servatrice/docker-compose.e2e.yml', 'scripts/check-path-case.mjs', 'packages/new/index.ts',
  ]) {
    assert.deepEqual(routeChanges(`M\0${path}\0M\0packages/webatrice/src/App.tsx\0`), full, path);
  }
});

test('an unknown base keeps every check, including changeset validation', () => {
  assert.deepEqual(routeChanges(null), { ...full, changesetTouched: true });
});
