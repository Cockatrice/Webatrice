import { readFileSync, writeFileSync } from 'node:fs';

const workspaces = ['sockatrice', 'datatrice', 'webatrice'];
const sections = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];

function syncField(entry, manifest, key, path) {
  for (const value of [entry[key], manifest[key]]) {
    if (typeof value !== 'string' || !value.trim()) throw new Error(`Missing or invalid ${path}.${key}`);
  }
  entry[key] = manifest[key];
}

export function syncWorkspaceLock(source, manifests) {
  const lock = JSON.parse(source);
  if (lock.lockfileVersion !== 3 || !lock.packages) throw new Error('Expected npm lockfile v3 with packages');
  // Refuse to reformat unrelated entries, including on checkouts with CRLF.
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const serialize = () => JSON.stringify(lock, null, 2).replaceAll('\n', newline) + newline;
  if (serialize() !== source) throw new Error('Unexpected package-lock.json formatting');

  for (const workspace of workspaces) {
    const path = `packages/${workspace}`;
    const name = `@cockatrice/${workspace}`;
    const manifest = manifests[workspace];
    const entry = lock.packages[path];
    const link = lock.packages[`node_modules/${name}`];
    if (manifest?.name !== name || entry?.name !== name || entry.link !== undefined) {
      throw new Error(`Expected ${name} in ${path}/package.json and package-lock.json`);
    }
    if (link?.link !== true || link.resolved !== path) throw new Error(`Expected workspace link for ${name} to ${path}`);

    syncField(entry, manifest, 'version', path);
    for (const section of sections) {
      for (const fields of [entry[section], manifest[section]]) {
        if (fields !== undefined && (!fields || typeof fields !== 'object' || Array.isArray(fields))) {
          throw new Error(`Invalid ${path}.${section}`);
        }
      }
      for (const target of workspaces) {
        const key = `@cockatrice/${target}`;
        if (entry[section]?.[key] === undefined && manifest[section]?.[key] === undefined) continue;
        syncField(entry[section] ?? {}, manifest[section] ?? {}, key, `${path}.${section}`);
      }
    }
  }
  return serialize();
}

if (import.meta.main) {
  const [, , mode] = process.argv;
  if (process.argv.length !== 3 || (mode !== '--check' && mode !== '--write')) throw new Error('Expected --check or --write');
  const source = readFileSync('package-lock.json', 'utf8');
  const manifests = Object.fromEntries(workspaces.map(name => [
    name, JSON.parse(readFileSync(`packages/${name}/package.json`, 'utf8')),
  ]));
  const updated = syncWorkspaceLock(source, manifests);
  if (updated !== source) {
    if (mode === '--check') throw new Error('Stale workspace versions or ranges. Run node scripts/workspace-lock.mjs --write');
    writeFileSync('package-lock.json', updated);
  }
}
