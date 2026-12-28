export const main = '.github/workflows/ci.yml';

export default async function check(ctx, t) {
  const w = await ctx.workflow();
  if (!w) return;
  const { rules } = ctx;
  const job = rules.jobsOf(w.data).build;
  if (!job) return t.fail('There is a build job', 'Keep the job called build.');
  const steps = rules.stepsOf(job);
  const i = rules.stepIndex(job, 'actions/cache');
  if (i < 0) return t.fail('An actions/cache step is there', 'Add a step that uses actions/cache before the build.');
  const step = steps[i];
  t.ok(!rules.floatingRef(rules.usesOf(step).ref), 'actions/cache is pinned to a version');
  const at = (k) => ctx.at(w.line(['jobs', 'build', 'steps', i, 'with', k]));
  const withs = step.with ?? {};
  t.ok(String(withs.path ?? '').split('\n').some((p) => /(^|\/)\.next\/cache\/?$/.test(p.trim())), 'It caches .next/cache',
    `path is "${withs.path ?? ''}"${at('path')}. Cache the .next/cache folder.`);
  const key = String(withs.key ?? '');
  t.ok(/\$\{\{\s*runner\.os\s*\}\}/.test(key), 'The key has the runner OS', `Start the key with runner.os${at('key')}, so Linux and Windows caches stay apart.`);
  const hashes = [...key.matchAll(/hashFiles\(([^)]*)\)/g)].map((m) => m[1]);
  t.ok(hashes.some((h) => /package-lock\.json/.test(h)), 'The key changes with package-lock.json', 'Add a hashFiles of the lock file to the key.');
  t.ok(hashes.some((h) => /\*\.(t|j)sx?/.test(h)), 'The key changes with the source files', 'Add a hashFiles of the source files (for example the .ts and .tsx files) to the key.');
  const restore = String(withs['restore-keys'] ?? '').split('\n').map((s) => s.trim()).filter(Boolean);
  t.ok(restore.length > 0, 'There is a restore-keys prefix', 'Add restore-keys, so a run with changed sources still restores a near cache.');
  if (restore.length) {
    const bad = restore.find((r) => !key.startsWith(r) || r === key);
    t.ok(!bad, 'The restore key is a prefix of the key',
      `"${bad}"${at('restore-keys')} is not the start of the key. It should be the key up to (and including) the dash before the source hash.`);
  }
  const build = rules.runIndex(job, /npm\s+run\s+build/);
  t.ok(build > i, 'The cache is restored before the build', 'Move the cache step above npm run build.');
  t.ok(i > rules.stepIndex(job, 'actions/checkout'), 'The cache step comes after checkout');
}
