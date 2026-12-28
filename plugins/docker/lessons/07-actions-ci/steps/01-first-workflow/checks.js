export const main = '.github/workflows/ci.yml';

export default async function check(ctx, t) {
  const w = await ctx.workflow();
  if (!w) return;
  const { rules } = ctx;
  const on = rules.triggers(w.data);
  const branches = [].concat(on.push?.branches ?? []);
  t.ok(on.push && branches.includes('main'), 'It runs on pushes to main',
    on.push ? 'It runs on pushes to every branch. Limit push to the main branch with a branches list.' : 'Add a push trigger for main.');
  t.ok('pull_request' in on, 'It runs on every pull request', 'Add the pull_request trigger, so every pull request is checked before it is merged.');

  const job = rules.jobsOf(w.data).test;
  if (!job) return t.fail('There is a test job', 'Keep the job called test.');
  const steps = rules.stepsOf(job);
  const floating = steps.map((s, i) => ({ u: rules.usesOf(s), i })).filter(({ u }) => u && rules.floatingRef(u.ref));
  t.ok(!floating.length, 'Every action is pinned to a version',
    floating.map(({ u, i }) => `${u.action}@${u.ref}${ctx.at(w.line(['jobs', 'test', 'steps', i, 'uses']))}`).join(', ') + ' follows a branch, which can change under you. Use a version tag like v7.');
  t.equal(rules.usesOf(steps[0])?.action ?? null, 'actions/checkout', 'The first step checks out the code',
    'The runner starts empty: check out the code first.');

  const node = rules.stepIndex(job, 'actions/setup-node');
  if (node < 0) return t.fail('setup-node installs Node', 'Add an actions/setup-node step after checkout.');
  const withs = steps[node].with ?? {};
  t.equal(String(withs['node-version'] ?? ''), '22', 'setup-node installs Node 22', 'Set node-version to 22.');
  t.equal(withs.cache ?? null, 'npm', 'setup-node caches npm', 'Add cache: npm, so installs reuse the downloaded packages.');

  const install = rules.runIndex(job, /\bnpm\s+(ci|install|i)\b/);
  t.ok(install >= 0 && /\bnpm\s+ci\b/.test(steps[install].run), 'It installs with npm ci',
    'npm install may change the lock file and is slower in CI. Use npm ci.');
  t.ok(install > node, 'The install runs after setup-node', 'Install after Node is set up.');
  const test = rules.runIndex(job, /\bnpm\s+(run\s+)?test\b/);
  t.ok(test > install, 'npm test runs after the install', 'Keep npm test as the last step.');
}
