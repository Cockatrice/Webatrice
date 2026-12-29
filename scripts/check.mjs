// The local check to run before pushing. It lints and typechecks the affected
// workspaces and runs the specs that can reach a changed file. CI still runs
// every spec and all three browsers, so there is no need to repeat those here.
//
//   node scripts/check.mjs [base]   compare with another base than origin/master
import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { routeChanges } from './ci-changes.mjs';
import { journeysFor } from './journeys.mjs';

// Files no import graph reaches, so a change to one runs the whole suite.
const RUNS_EVERY_SPEC = /(^|\/)(package(-lock)?\.json|tsconfig[^/]*\.json|vite(st)?\.[^/]*config\.m?ts|setupTests\.ts)$|(^|\/)__(mocks|test-utils)__\/|^packages\/webatrice\/(public|scripts)\//;

// Turns the changed paths into the commands to run, in stages.
export function planChecks(changes, { base, built, workers }) {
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
  const setup = [workspace('webatrice', 'prebuild')];
  if (gates.datatriceGate || !built) {
    setup.push(['npx', 'turbo', 'run', 'build', '--filter', '@cockatrice/datatrice']);
  }
  // A deleted file has no importers left to follow, so run everything.
  const everySpec = gates.datatriceGate || changes.some(({ status, path }) => status === 'D' || RUNS_EVERY_SPEC.test(path));
  const related = [`--maxWorkers=${workers}`, ...(everySpec ? [] : ['--changed', base, '--passWithNoTests'])];
  return {
    setup,
    checks: [
      ...first,
      ['npx', 'turbo', 'run', 'lint', 'typecheck', '--only', '--continue', ...filters],
      workspace('webatrice', 'i18n:check'),
    ],
    specs: [
      ...packages.filter((name) => name !== 'webatrice')
        .flatMap((name) => [workspace(name, 'test:coverage'), workspace(name, 'test:integration:coverage')]),
      workspace('webatrice', 'test:integration', ...related),
      workspace('webatrice', 'test', ...related),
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

function run([command, ...args]) {
  const started = Date.now();
  const label = [command, ...args].join(' ');
  return new Promise((resolve) => {
    let output = '';
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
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
    built: ['sockatrice', 'datatrice'].every((name) => existsSync(`packages/${name}/dist/index.d.ts`)),
    workers: Math.max(1, Math.floor(availableParallelism() / 2)),
  });
  if (!await inTurn(setup)) {
    return false;
  }
  const results = await Promise.all([inTurn(checks), inTurn(specs)]);
  const journeys = journeysFor(changes.map(({ path }) => path));
  if (journeys.length) {
    console.log(`\nBrowser journeys that fit this change: node scripts/journeys.mjs ${journeys.join(' ')}`);
  }
  return results.every(Boolean);
}

if (import.meta.main) {
  process.exitCode = await main() ? 0 : 1;
}
