export const main = '.github/workflows/ci.yml';

const has = (list, ...want) => want.every((w) => [].concat(list ?? []).map(String).includes(String(w)));
const reads = (v, name) => new RegExp(`\\$\\{\\{\\s*matrix\\.${name.replace('-', '\\-')}\\s*\\}\\}`).test(String(v ?? ''));

export default async function check(ctx, t) {
  const w = await ctx.workflow();
  if (!w) return;
  const { rules } = ctx;
  const job = rules.jobsOf(w.data).test;
  if (!job) return t.fail('There is a test job', 'Keep the job called test.');
  const m = job.strategy?.matrix;
  if (!m || typeof m !== 'object') return t.fail('The job has a matrix', 'Add strategy, with a matrix under it, to the test job.');
  t.ok(has(m['node-version'], 22, 24), 'The matrix has Node 22 and 24', `node-version is ${JSON.stringify(m['node-version'] ?? null)}. List 22 and 24.`);
  t.ok(has(m.os, 'ubuntu-latest', 'windows-latest'), 'The matrix has ubuntu-latest and windows-latest', `os is ${JSON.stringify(m.os ?? null)}.`);
  t.ok(reads(job['runs-on'], 'os'), 'runs-on comes from the matrix',
    `runs-on is "${job['runs-on']}"${ctx.at(w.line(['jobs', 'test', 'runs-on']))}, so every combination runs on the same system. Read the os from the matrix.`);
  const node = rules.stepIndex(job, 'actions/setup-node');
  t.ok(node >= 0 && reads(rules.stepsOf(job)[node].with?.['node-version'], 'node-version'), 'setup-node takes the Node version from the matrix',
    'Set node-version to the matrix value, or every job installs the same Node.');
  t.equal(job.strategy['fail-fast'] ?? true, false, 'One failure does not cancel the others',
    'fail-fast is true by default: the first failure cancels the other combinations. Set it to false.');
}
