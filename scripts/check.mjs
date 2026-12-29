// The local check to run before pushing. It lints and typechecks the affected
// workspaces and runs the specs that can reach a changed file. CI still runs
// every spec and all three browsers, so there is no need to repeat those here.
//
//   node scripts/check.mjs [base]   compare with another base than origin/master
import { execFileSync, spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { routeChanges } from './ci-changes.mjs';
import { journeysFor, SERVER_STACK } from './journeys.mjs';

// Vitest finds affected specs by following imports, which works for app code and
// its translations. A change to any other app file (styles, config, fixtures,
// shared test setup) runs every spec, because nothing may import it.
const FOLLOWS_IMPORTS = /^packages\/webatrice\/((src|integration)\/.*\.(tsx?|i18n\.json)$|(e2e|layout-tests)\/|playwright\.config\.ts$)/;
const TEST_SETUP = /(^|\/)(setupTests\.ts$|__(mocks|test-utils)__\/|integration\/src\/helpers\/)/;

// Turns the changed paths into the commands to run, in stages.
export function planChecks(changes, { base, workers, diskSpecs }) {
  const gates = routeChanges(changes.map(({ status, path }) => `${status}\0${path}\0`).join(''));
  const paths = changes.map(({ path }) => path);
  const packages = [
    gates.sockatriceGate && 'sockatrice', gates.datatriceGate && 'datatrice', gates.appGate && 'webatrice',
  ].filter(Boolean);
  const filters = packages.flatMap((name) => ['--filter', `@cockatrice/${name}`]);
  const workspace = (name, script, ...args) =>
    ['npm', 'run', '-w', `@cockatrice/${name}`, script, ...(args.length ? ['--', ...args] : [])];

  const first = [['node', 'scripts/check-path-case.mjs']];
  if (paths.some((path) => /^(scripts|\.github|packages\/webatrice\/e2e\/specs)\//.test(path))) {
    first.push(['node', '--test', 'scripts/check*.test.mjs', 'scripts/ci-*.test.mjs', 'scripts/journeys.test.mjs', 'scripts/release-checks.test.mjs', 'scripts/workspace-lock.test.mjs']);
  }
  if (!packages.length) {
    return { setup: [], checks: first, specs: [] };
  }
  // A deleted file has no importers left to follow, so it also runs everything.
  const everySpec = gates.datatriceGate || changes.some(({ status, path }) => routeChanges(`${status}\0${path}\0`).appGate
    && (status === 'D' || !FOLLOWS_IMPORTS.test(path) || TEST_SETUP.test(path)));
  const related = [`--maxWorkers=${workers}`, ...(everySpec ? [] : ['--changed', base, '--passWithNoTests'])];
  return {
    setup: [
      workspace('webatrice', 'prebuild'),
      ['npx', 'turbo', 'run', 'build', '--filter', '@cockatrice/datatrice'],
    ],
    checks: [
      ...first,
      // Not --only: that would replay an app typecheck cached before a library changed.
      ['npx', 'turbo', 'run', 'lint', 'typecheck', '--continue', ...filters],
      workspace('webatrice', 'i18n:check'),
    ],
    specs: [
      ...packages.filter((name) => name !== 'webatrice')
        .flatMap((name) => [workspace(name, 'test:coverage'), workspace(name, 'test:integration:coverage')]),
      workspace('webatrice', 'test:integration', ...related),
      workspace('webatrice', 'test', ...related),
      ...(everySpec || !diskSpecs.length ? [] : [workspace('webatrice', 'test', `--maxWorkers=${workers}`, ...diskSpecs)]),
    ],
  };
}

export function parseChanges(diff, untracked) {
  const fields = diff.split('\0');
  const changes = [];
  for (let i = 0; i + 1 < fields.length; i += 2) {
    changes.push({ status: fields[i], path: fields[i + 1] });
  }
  return changes.concat(untracked.split('\0').filter(Boolean).map((path) => ({ status: 'A', path })));
}

// Some unit specs read other files directly, such as the guard that scans the
// source for unsafe animations and the one that builds the service worker, so imports can't show what affects them.
export function findDiskSpecs(git) {
  return git('grep', '--untracked', '-lE', 'node:fs|import\\.meta\\.glob|\\?raw', '--',
    'packages/webatrice/src/*.spec.ts', 'packages/webatrice/src/*.spec.tsx', 'packages/webatrice/scripts/*.spec.mjs')
    .split('\n').filter(Boolean).map((path) => path.slice('packages/webatrice/'.length));
}

function run([command, ...args]) {
  const started = Date.now();
  const label = [command, ...args].join(' ');
  return new Promise((resolve) => {
    let output = '';
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' });
    child.stdout.on('data', (chunk) => {
      output += chunk;
    });
    child.stderr.on('data', (chunk) => {
      output += chunk;
    });
    child.on('error', (error) => {
      output += error.message;
    });
    child.on('close', (code) => {
      console.log(`${code === 0 ? 'PASS' : 'FAIL'} ${((Date.now() - started) / 1000).toFixed(1)}s  ${label}`);
      if (code !== 0) {
        console.log(output);
      }
      resolve(code === 0);
    });
  });
}

async function inTurn(commands) {
  let passed = true;
  for (const command of commands) {
    passed = await run(command) && passed;
  }
  return passed;
}

async function main() {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const base = git('merge-base', 'HEAD', process.argv[2] ?? 'origin/master').trim();
  const changes = parseChanges(
    git('diff', '--name-status', '--no-renames', '--ignore-submodules=none', '-z', base),
    git('ls-files', '--others', '--exclude-standard', '-z'),
  );
  if (!changes.length) {
    console.log(`Nothing changed since ${base.slice(0, 8)}.`);
    return true;
  }
  const { setup, checks, specs } = planChecks(changes, {
    base,
    workers: Math.max(1, Math.floor(availableParallelism() / 2)),
    diskSpecs: findDiskSpecs(git),
  });
  if (!await inTurn(setup)) {
    return false;
  }
  const results = await Promise.all([inTurn(checks), inTurn(specs)]);
  const paths = changes.map(({ path }) => path);
  const journeys = journeysFor(paths);
  if (journeys.length) {
    console.log(`\nBrowser journeys that fit this change: node scripts/journeys.mjs ${journeys.join(' ')}`);
    if (paths.some((path) => SERVER_STACK.test(path))) {
      console.log('Run node scripts/journeys.mjs stop first. This changes the test server, and an existing database keeps its old contents.');
    }
  }
  return results.every(Boolean);
}

if (import.meta.main) {
  process.exitCode = await main() ? 0 : 1;
}
