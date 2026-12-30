import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { findDiskSpecs, parseChanges, planChecks } from './check.mjs';

const options = { base: 'abc123', workers: 2, diskSpecs: ['src/a-guard.spec.ts'] };
const plan = (...paths) => {
  const { setup, checks, specs } = planChecks(paths.map((path) => ({ status: 'M', path })), options);
  return { setup: setup.map((c) => c.join(' ')), checks: checks.map((c) => c.join(' ')), specs: specs.map((c) => c.join(' ')) };
};
const appSpecs = (args) => ['test:integration', 'test'].map((script) =>
  `npm run -w @cockatrice/webatrice ${script} -- --maxWorkers=2${args}`);
const related = ' --changed abc123 --passWithNoTests';
const affected = [...appSpecs(related), 'npm run -w @cockatrice/webatrice test -- --maxWorkers=2 src/a-guard.spec.ts'];
const setupCommands = ['npm run -w @cockatrice/webatrice prebuild', 'npx turbo run build --filter @cockatrice/datatrice'];

test('documentation runs no specs', () => {
  assert.deepEqual(plan('README.md'), { setup: [], checks: ['node scripts/check-path-case.mjs'], specs: [] });
});

test('an app edit runs the specs that reach it', () => {
  const { setup, checks, specs } = plan('packages/webatrice/src/App.tsx');
  assert.deepEqual(setup, setupCommands);
  assert.ok(checks.some((c) => c.includes('lint typecheck') && c.includes('webatrice') && !c.includes('datatrice')));
  assert.deepEqual(specs, affected);
  for (const path of ['src/features/game/Game.i18n.json', 'integration/src/a.spec.tsx', 'e2e/specs/decks.spec.ts']) {
    assert.deepEqual(plan(`packages/webatrice/${path}`).specs, affected, path);
  }
  assert.deepEqual(plan('packages/webatrice/src/App.tsx', 'README.md').specs, affected);
});

test('changes no import graph can follow run every app spec', () => {
  for (const path of ['vite.config.mts', 'package.json', 'src/setupTests.ts', 'src/__test-utils__/index.ts',
    'src/hooks/__mocks__/useSettings.ts', 'public/preflight.js', 'tsconfig.json',
    'src/styles/tokens.css', 'src/styles/theme.css', 'src/styles/font-scale.mts',
    'src/services/replay/__fixtures__/game.cor', 'integration/src/helpers/setup.ts']) {
    assert.deepEqual(plan(`packages/webatrice/${path}`).specs, appSpecs(''), path);
  }
  const { specs } = planChecks([{ status: 'D', path: 'packages/webatrice/src/old.ts' }], options);
  assert.deepEqual(specs.map((c) => c.join(' ')), appSpecs(''));
});

test('a library edit rebuilds it and tests every consumer', () => {
  const data = plan('packages/datatrice/src/index.ts');
  assert.deepEqual(data.setup, setupCommands);
  assert.equal(data.specs.length, 4);
  assert.deepEqual(data.specs.slice(-2), appSpecs(''));
  assert.equal(plan('packages/sockatrice/src/index.ts').specs.length, 6);
  assert.equal(plan('package-lock.json').specs.length, 6);
});

test('a cached typecheck is never reused across a library change', () => {
  assert.ok(plan('packages/webatrice/src/App.tsx').checks.every((c) => !c.includes('--only')));
});

test('the specs that scan source files are found', () => {
  const found = findDiskSpecs((...args) => execFileSync('git', args, { encoding: 'utf8', cwd: new URL('..', import.meta.url) }));
  assert.ok(found.includes('src/services/theme/palettes.spec.ts'));
  assert.ok(found.includes('src/styles/board-motion-guard.spec.ts'));
  assert.ok(found.includes('scripts/service-worker-plugin.spec.mjs'));
});

test('committed, uncommitted and untracked files all count', () => {
  assert.deepEqual(parseChanges('M\0a.ts\0D\0b.ts\0', 'new file.ts\0'), [
    { status: 'M', path: 'a.ts' }, { status: 'D', path: 'b.ts' }, { status: 'A', path: 'new file.ts' },
  ]);
});
