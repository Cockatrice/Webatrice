import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync, cpSync, existsSync, globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { checkPackedLibraries, libraryIdentity } from './release-checks.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

// Redux is a peer only for React Redux's types, and a core project may hold an older
// major. Our own code and types must reach Redux through Toolkit, never directly.
const VIA_TOOLKIT = ['redux', 'redux-thunk'];

function checkImports(dir, pkg) {
  const declared = new Set(Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies }));
  const files = globSync('dist/**/*.{js,d.ts}', { cwd: dir });
  for (const suffix of ['.js', '.d.ts']) assert.ok(files.some(file => file.endsWith(suffix)), `${pkg.name} has no ${suffix} files`);
  for (const file of files) {
    // The compiler's scanner sees every import form and ignores comments and strings.
    for (const { fileName } of ts.preProcessFile(readFileSync(join(dir, file), 'utf8'), true, true).importedFiles) {
      if (fileName.startsWith('.')) continue;
      const dep = fileName.split('/').slice(0, fileName.startsWith('@') ? 2 : 1).join('/');
      assert.ok(!VIA_TOOLKIT.includes(dep), `${pkg.name}/${file} imports ${fileName} directly`);
      assert.ok(declared.has(dep), `${pkg.name}/${file} imports undeclared ${fileName}`);
    }
  }
  // tsup bundles undeclared packages, which would hide the import. The source maps still name them.
  const maps = globSync('dist/**/*.js.map', { cwd: dir });
  assert.ok(maps.length, `${pkg.name} has no source maps`);
  for (const map of maps) {
    const bundled = JSON.parse(readFileSync(join(dir, map), 'utf8')).sources.filter(source => source.includes('node_modules/'));
    assert.deepEqual(bundled, [], `${pkg.name}/${map} bundles a package`);
  }
}

test('the packed libraries work as ESM and expose valid declarations', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'webatrice-consumer-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const modules = join(cwd, 'node_modules');
  const libraries = ['sockatrice', 'datatrice'].map(dir =>
    libraryIdentity(dir, JSON.parse(readFileSync(join(root, 'packages', dir, 'package.json'), 'utf8'))));
  const packed = JSON.parse(execFileSync('npm', [
    'pack', '--json', '--offline', '--ignore-scripts', ...libraries.flatMap(({ name }) => ['-w', name]),
  ], {
    cwd: root,
    shell: process.platform === 'win32',
    env: { ...process.env, npm_config_pack_destination: cwd, npm_config_cache: join(cwd, 'cache') },
  }));
  checkPackedLibraries(packed, libraries);

  const manifest = dir => JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const link = (dep, to) => {
    const dest = join(to, dep);
    mkdirSync(dirname(dest), { recursive: true });
    symlinkSync(join(root, 'node_modules', dep), dest, 'junction');
  };

  // Lay the consumer out like `npm install --install-strategy=nested`. The top level
  // holds the packages a consumer asks for and the required peers npm adds. Each
  // package keeps its own dependencies, so an undeclared or hoisted one is missing.
  const deps = new Set([
    'react', 'react-dom', 'react-redux', 'vitest', '@types/node', '@types/react', '@types/react-dom',
  ]);
  const imports = [];
  for (const { name, version, file } of libraries) {
    const dir = join(modules, name);
    mkdirSync(dir, { recursive: true });
    execFileSync('tar', ['-xzf', join(cwd, file), '--strip-components=1', '-C', dir]);
    const pkg = manifest(dir);
    assert.equal(pkg.name, name);
    assert.equal(pkg.version, version);
    for (const dep of Object.keys(pkg.peerDependencies)) {
      if (pkg.peerDependenciesMeta?.[dep]?.optional) assert.ok(deps.has(dep), `${name} has an untested optional peer ${dep}`);
      deps.add(dep);
    }
    for (const dep of Object.keys(pkg.dependencies)) {
      // npm shares one protobuf copy because both libraries accept the same version.
      if (dep !== '@bufbuild/protobuf') link(dep, join(dir, 'node_modules'));
    }
    checkImports(dir, pkg);
    for (const [key, target] of Object.entries(pkg.exports)) {
      for (const path of [target.types, target.import]) assert.ok(existsSync(join(dir, path)), `${name} missing ${path}`);
      imports.push(`import * as entry${imports.length} from '${name}${key.slice(1)}';`);
    }
  }
  for (const dep of deps) {
    if (dep !== 'react-redux' && !libraries.some(({ name }) => name === dep)) link(dep, modules);
  }
  // React Redux's types import its optional redux peer. Through a link they would find
  // the workspace's copy, so use a real copy that only sees what the consumer has.
  const reactRedux = join(modules, 'react-redux');
  cpSync(join(root, 'node_modules/react-redux'), reactRedux, { recursive: true });
  for (const dep of Object.keys(manifest(reactRedux).dependencies ?? {})) {
    if (!existsSync(join(reactRedux, 'node_modules', dep))) link(dep, join(reactRedux, 'node_modules'));
  }

  const run = (...args) => execFileSync(process.execPath, args, { cwd, stdio: 'inherit' });
  for (const file of ['library-consumer.mts', 'library-types.mts', 'library-hooks.spec.ts']) {
    copyFileSync(join(root, 'scripts/fixtures', file), join(cwd, file));
  }
  writeFileSync(join(cwd, 'entries.mts'), imports.join('\n'));
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ type: 'module', private: true }));
  writeFileSync(join(cwd, 'tsconfig.json'), JSON.stringify({
    compilerOptions: { strict: true, declaration: true, skipLibCheck: false, target: 'ES2022', types: ['node'] },
    files: [
      'entries.mts', 'library-consumer.mts', 'library-types.mts', 'library-hooks.spec.ts',
      ...globSync('node_modules/@cockatrice/*/dist/**/*.d.ts', { cwd }),
    ],
  }));
  // Consumers may use either compiler. Both packages supply a `tsc` command, so use exact paths.
  for (const [compiler, major] of [['typescript', 6], ['@typescript/native', 7]]) {
    const tsc = join(root, 'node_modules', compiler, 'bin/tsc');
    assert.match(execFileSync(process.execPath, [tsc, '--version'], { encoding: 'utf8' }), new RegExp(`^Version ${major}\\.`));
    run(tsc, '--module', 'ESNext', '--moduleResolution', 'Bundler', '--noEmit');
    run(tsc, '--module', 'NodeNext', '--moduleResolution', 'NodeNext');
  }
  run('library-consumer.mjs');
  run(join(modules, 'vitest/vitest.mjs'), 'run', '--maxWorkers=1', 'library-hooks.spec.ts');
});
