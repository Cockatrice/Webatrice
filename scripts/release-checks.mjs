import { execFileSync } from 'node:child_process';

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

function version(ref, dir) {
  const { version } = JSON.parse(git('show', `${ref}:${dir}/package.json`));
  if (!version || typeof version !== 'string') throw new Error(`Missing version in ${ref}:${dir}/package.json`);
  return version;
}

function detect() {
  const changed = git('diff', '--no-renames', '--name-only', '--diff-filter=AM', 'HEAD^1', 'HEAD', '--', 'packages/*/CHANGELOG.md').split('\n');
  for (const name of ['sockatrice', 'datatrice', 'webatrice']) {
    const dir = `packages/${name}`;
    if (!changed.includes(`${dir}/CHANGELOG.md`)) continue;
    if (version('HEAD^1', dir) !== version('HEAD', dir)) console.log(`${name}Released=true`);
  }
}

function verifyTag(tag) {
  const ref = `refs/tags/${tag}`;
  const remote = git('ls-remote', '--tags', 'origin', ref, `${ref}^{}`);
  if (!remote) return;
  const refs = new Map(remote.split('\n').map(line => line.split('\t').reverse()));
  const target = refs.get(`${ref}^{}`) ?? refs.get(ref);
  if (target !== git('rev-parse', 'HEAD')) throw new Error(`Release tag ${tag} does not match the tested commit`);
}

const [command, tag] = process.argv.slice(2);
if (command === 'detect') detect();
else if (command === 'verify-tag' && tag) verifyTag(tag);
else throw new Error('Expected detect or verify-tag <tag>');
