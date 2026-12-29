// Decides whether a push to master can reuse the CI run of the pull request it
// merged. Branch protection only merges up-to-date branches, so the merge commit
// normally holds exactly the files that the pull request's run already tested.
// Anything unexpected, including an API failure, means a full run.
import { execFileSync } from 'node:child_process';

const WORKFLOW = '.github/workflows/ci.yml';

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

// The branch commit whose files are identical to the merge, or null. The branch
// must already contain the previous master, otherwise its run tested other files.
export function mergedHead(run = git) {
  const [, base, head, extra] = run('rev-list', '--parents', '-1', 'HEAD').split(' ');
  if (!head || extra || run('merge-base', base, head) !== base) {
    return null;
  }
  return run('rev-parse', 'HEAD^{tree}') === run('rev-parse', `${head}^{tree}`) ? head : null;
}

export function reusableRun(runs, head) {
  return runs.find((run) => run.head_sha === head && run.event === 'pull_request' &&
    run.path?.split('@')[0] === WORKFLOW && run.status === 'completed' && run.conclusion === 'success') ?? null;
}

async function main() {
  const head = mergedHead();
  if (!head) {
    console.error('This push is not an up-to-date merge. Running every selected check.');
    return null;
  }
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_TOKEN } = process.env;
  const url = `${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/actions/workflows/ci.yml/runs?event=pull_request&head_sha=${head}&per_page=100`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    throw new Error(`GitHub answered ${response.status}`);
  }
  const run = reusableRun((await response.json()).workflow_runs, head);
  console.error(run ? `The same files passed in ${run.html_url}` : `No passing pull request run for ${head}. Running every selected check.`);
  return run;
}

if (import.meta.main) {
  const run = await main().catch((error) => {
    console.error(`Could not look for an earlier run (${error.message}). Running every selected check.`);
    return null;
  });
  console.log(`tested=${Boolean(run)}`);
}
