export const main = '.github/workflows/ci.yml';

export default async function check(ctx, t) {
  const w = await ctx.workflow();
  if (!w) return;
  const { rules } = ctx;
  const on = rules.triggers(w.data);
  t.ok([].concat(on.push?.branches ?? []).includes('main') && 'pull_request' in on, 'It runs on pushes to main and on pull requests');
  const job = rules.jobsOf(w.data).test;
  if (!job) return t.fail('There is a test job');
  const steps = rules.stepsOf(job);
  const pnpm = rules.stepIndex(job, 'pnpm/action-setup');
  const node = rules.stepIndex(job, 'actions/setup-node');
  t.ok(pnpm >= 0, 'pnpm/action-setup installs pnpm', 'Add a pnpm/action-setup step instead of installing pnpm with npm.');
  t.ok(pnpm >= 0 && !rules.floatingRef(rules.usesOf(steps[pnpm]).ref), 'pnpm/action-setup is pinned to a version');
  t.ok(pnpm >= 0 && node > pnpm, 'pnpm is set up before setup-node', 'setup-node looks for pnpm to find its cache folder: put pnpm/action-setup first.');
  t.equal(steps[node]?.with?.cache ?? null, 'pnpm', 'setup-node caches pnpm', 'Set cache: pnpm.');
  t.equal(String(steps[node]?.with?.['node-version'] ?? ''), '22', 'Node 22 is set up');
  const install = rules.runIndex(job, /\bpnpm\s+(install|i)\b/);
  t.ok(install >= 0 && /--frozen-lockfile/.test(steps[install].run), 'It installs with --frozen-lockfile',
    'Use pnpm install --frozen-lockfile: in CI an out-of-date lock file must fail, not be rewritten.');
  t.ok(!steps.some((s) => /npm\s+(install|i)\s+-g\s+pnpm/.test(s.run ?? '')), 'pnpm is not installed with npm');
  t.ok(rules.runIndex(job, /\bpnpm\s+(run\s+)?test\b/) > install, 'pnpm test runs after the install');
}
