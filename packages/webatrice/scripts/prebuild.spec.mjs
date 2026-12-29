// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { devNull, tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, expect, it } from 'vitest';

let root;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'webatrice prebuild '));
  copyFileSync(new URL('../prebuild.js', import.meta.url), join(root, 'prebuild.js'));
  mkdirSync(join(root, 'src'));
  return () => rmSync(root, { recursive: true, force: true });
});

function translate() {
  return spawnSync(process.execPath, ['prebuild.js', '-i18nOnly'], { cwd: root, encoding: 'utf8' });
}

it('creates public/version.txt with the full commit SHA and a newline', () => {
  // A detached HEAD is enough for git rev-parse without creating a commit.
  const sha = 'dc189d54722a9f31d049623196d3b9a50555fdae';
  const gitDir = join(root, '.git');
  mkdirSync(join(gitDir, 'objects'), { recursive: true });
  mkdirSync(join(gitDir, 'refs'));
  writeFileSync(join(gitDir, 'HEAD'), `${sha}\n`);

  const { status, stderr } = spawnSync(process.execPath, ['prebuild.js'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, GIT_DIR: gitDir, GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: '1' },
  });
  expect(status, stderr).toBe(0);
  expect(readFileSync(join(root, 'public/version.txt'), 'utf8')).toBe(`${sha}\n`);
});

it('merges UTF-8 catalogs in POSIX path order without writing a version', () => {
  mkdirSync(join(root, 'src/foo'));
  writeFileSync(join(root, 'src/foo/a.i18n.json'), '\uFEFF{"nested":{"title":"Café"}}');
  writeFileSync(join(root, 'src/foo-z.i18n.json'), '{"first":"z"}');
  writeFileSync(join(root, 'src/fooZ.i18n.json'), '{"last":"a"}');

  const { status, stderr } = translate();
  expect(status, stderr).toBe(0);
  expect(readFileSync(join(root, 'src/i18n-default.json'), 'utf8')).toBe(
    JSON.stringify({ first: 'z', nested: { title: 'Café' }, last: 'a' }, null, 2),
  );
  expect(existsSync(join(root, 'public'))).toBe(false);
});

it.each([
  ['malformed JSON', '{', 'b.i18n.json'],
  ['a duplicate after an empty value', '{"label":"new"}', 'i18n key collision: label'],
])('rejects %s and preserves the existing catalog', (_, input, diagnostic) => {
  writeFileSync(join(root, 'src/a.i18n.json'), '{"label":""}');
  writeFileSync(join(root, 'src/b.i18n.json'), input);
  writeFileSync(join(root, 'src/i18n-default.json'), 'previous');

  const { status, stderr } = translate();
  expect(status).toBe(1);
  expect(stderr).toContain(diagnostic);
  expect(readFileSync(join(root, 'src/i18n-default.json'), 'utf8')).toBe('previous');
});

it('fails when the catalog cannot be written', () => {
  mkdirSync(join(root, 'src/i18n-default.json'));
  const { status, stderr } = translate();
  expect(status).toBe(1);
  expect(stderr).toContain('i18n-default.json');
});
