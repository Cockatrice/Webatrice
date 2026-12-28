import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync, existsSync, globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

test('the packed libraries work as ESM and expose valid declarations', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'webatrice-consumer-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const modules = join(cwd, 'node_modules');
  const tarballs = JSON.parse(execFileSync('npm', [
    'pack', '--json', '--offline', '--ignore-scripts', '-w', '@cockatrice/sockatrice', '-w', '@cockatrice/datatrice',
  ], {
    cwd: root,
    shell: process.platform === 'win32',
    env: { ...process.env, npm_config_pack_destination: cwd, npm_config_cache: join(cwd, 'cache') },
  }));

  // Keep the workspace links and undeclared, hoisted packages out of the consumer.
  // React DOM and the three @types packages are dev tools for the fixtures.
  const deps = new Set(['react-dom', '@types/node', '@types/react', '@types/react-dom']);
  const imports = [];
  for (const { name, filename } of tarballs) {
    const dir = join(modules, name);
    mkdirSync(dir, { recursive: true });
    execFileSync('tar', ['-xzf', join(cwd, filename), '--strip-components=1', '-C', dir]);
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies })) deps.add(dep);
    for (const [key, target] of Object.entries(pkg.exports)) {
      for (const path of [target.types, target.import]) assert.ok(existsSync(join(dir, path)), `${name} missing ${path}`);
      imports.push(`import * as entry${imports.length} from '${name}${key.slice(1)}';`);
    }
  }
  for (const dep of deps) {
    if (tarballs.some(({ name }) => name === dep)) continue;
    const dest = join(modules, dep);
    mkdirSync(dirname(dest), { recursive: true });
    symlinkSync(join(root, 'node_modules', dep), dest, 'junction');
  }

  const run = (...args) => execFileSync(process.execPath, args, { cwd, stdio: 'inherit' });
  for (const file of ['library-consumer.mts', 'library-hooks.spec.ts']) {
    copyFileSync(join(root, 'scripts/fixtures', file), join(cwd, file));
  }
  writeFileSync(join(cwd, 'entries.mts'), imports.join('\n'));
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ type: 'module', private: true }));
  writeFileSync(join(cwd, 'tsconfig.json'), JSON.stringify({
    compilerOptions: { strict: true, skipLibCheck: false, target: 'ES2022', types: ['node'] },
    files: [
      'entries.mts', 'library-consumer.mts', 'library-hooks.spec.ts',
      ...globSync('node_modules/@cockatrice/*/dist/**/*.d.ts', { cwd }),
    ],
  }));
  const tsc = join(root, 'node_modules/typescript/bin/tsc');
  run(tsc, '--module', 'ESNext', '--moduleResolution', 'Bundler', '--noEmit');
  run(tsc, '--module', 'NodeNext', '--moduleResolution', 'NodeNext');
  run('library-consumer.mjs');
  run(join(modules, 'vitest/vitest.mjs'), 'run', '--maxWorkers=1', 'library-hooks.spec.ts');
});
