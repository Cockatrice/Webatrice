import { execFileSync } from 'node:child_process';

function isDocumentation(path) {
  return path.endsWith('.md') && (
    !path.includes('/') || path.startsWith('docs/') || path.startsWith('architecture/') ||
    path.startsWith('.github/instructions/') || path.startsWith('.claude/agents/') ||
    /^packages\/[^/]+\/README\.md$/.test(path)
  );
}

export function routeChanges(diff) {
  if (diff === null) {
    return { appGate: true, datatriceGate: true, sockatriceGate: true, changesetTouched: true };
  }

  const gates = { appGate: false, datatriceGate: false, sockatriceGate: false, changesetTouched: false };
  const fields = diff.split('\0');
  for (let i = 0; i < fields.length - 1; i += 2) {
    const status = fields[i];
    const path = fields[i + 1];
    if (/^\.changeset\/[^/]+\.md$/.test(path)) {
      if (status !== 'D' && path !== '.changeset/README.md') gates.changesetTouched = true;
      continue;
    }
    if (isDocumentation(path)) continue;

    gates.appGate = true;
    const release = /^packages\/[^/]+\/CHANGELOG\.md$/.test(path);
    if (!release && path.startsWith('packages/webatrice/')) continue;
    gates.datatriceGate = true;
    if (!release && path.startsWith('packages/datatrice/')) continue;
    gates.sockatriceGate = true;
  }
  return gates;
}

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
}

if (import.meta.main) {
  const [, parent, secondParent] = git('rev-list', '--parents', '-1', 'HEAD').trim().split(' ');
  const knownBase = process.env.GITHUB_EVENT_NAME === 'pull_request'
    ? Boolean(secondParent)
    : parent && parent === process.env.BEFORE;
  const diff = knownBase ? git('diff', '--name-status', '--no-renames', '--ignore-submodules=none', '-z', parent, 'HEAD') : null;
  const gates = routeChanges(diff);
  for (const [key, value] of Object.entries(gates)) {
    console.log(`${key}=${value}`);
  }
}
