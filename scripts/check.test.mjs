import assert from 'node:assert/strict';
import test from 'node:test';
import { parseChanges, planChecks } from './check.mjs';

const options = { base: 'abc123', built: true, workers: 2 };
const plan = (...paths) => {
  const { setup, checks, specs } = planChecks(paths.map((path) => ({ status: 'M', path })), options);
  return { setup: setup.map((c) => c.join(' ')), checks: checks.map((c) => c.join(' ')), specs: specs.map((c) => c.join(' ')) };
};
const appSpecs = (args) => ['test:integration', 'test'].map((script) =>
  `npm run -w @cockatrice/webatrice ${script} -- --maxWorkers=2${args}`);
const related = ' --changed abc123 --passWithNoTests';

test('documentation runs no specs', () => {
  assert.deepEqual(plan('README.md'), { setup: [], checks: ['node scripts/check-path-case.mjs'], specs: [] });
});

test('an app edit runs the specs that reach it', () => {
  const { setup, checks, specs } = plan('packages/webatrice/src/App.tsx');
  assert.deepEqual(setup, ['npm run -w @cockatrice/webatrice prebuild']);
  assert.ok(checks.some((c) => c.includes('lint typecheck') && c.includes('webatrice') && !c.includes('datatrice')));
  assert.deepEqual(specs, appSpecs(related));
});

test('changes no import graph can follow run every app spec', () => {
  for (const path of ['vite.config.mts', 'package.json', 'src/setupTests.ts', 'src/__test-utils__/index.ts',
    'src/hooks/__mocks__/useSettings.ts', 'public/preflight.js', 'tsconfig.json']) {
    assert.deepEqual(plan(`packages/webatrice/${path}`).specs, appSpecs(''), path);
  }
  const { specs } = planChecks([{ status: 'D', path: 'packages/webatrice/src/old.ts' }], options);
  assert.deepEqual(specs.map((c) => c.join(' ')), appSpecs(''));
});

test('a library edit rebuilds it and tests every consumer', () => {
  const data = plan('packages/datatrice/src/index.ts');
  assert.ok(data.setup.some((c) => c.includes('turbo run build')));
  assert.equal(data.specs.length, 4);
  assert.deepEqual(data.specs.slice(-2), appSpecs(''));
  assert.equal(plan('packages/sockatrice/src/index.ts').specs.length, 6);
  assert.equal(plan('package-lock.json').specs.length, 6);
});

test('unbuilt libraries are built first', () => {
  const { setup } = planChecks([{ status: 'M', path: 'packages/webatrice/src/App.tsx' }], { ...options, built: false });
  assert.ok(setup.some((c) => c.includes('build')));
});

test('committed, uncommitted and untracked files all count', () => {
  assert.deepEqual(parseChanges('M\0a.ts\0D\0b.ts\0', 'new file.ts\0'), [
    { status: 'M', path: 'a.ts' }, { status: 'D', path: 'b.ts' }, { status: 'A', path: 'new file.ts' },
  ]);
});
