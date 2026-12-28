export const main = '.github/workflows/cicd.yml';

const envName = (e) => (typeof e === 'string' ? e : e?.name);
const group = (c) => (typeof c === 'string' ? c : c?.group);

export default async function check(ctx, t) {
  const w = await ctx.workflow();
  if (!w) return;
  const { rules } = ctx;
  const on = rules.triggers(w.data);
  t.ok([].concat(on.push?.tags ?? []).some((p) => /^v\*/.test(p)), 'Version tags start the workflow', "Add tags: ['v*'] under push.");
  const jobs = rules.jobsOf(w.data);
  t.ok(!jobs.deploy, 'The old deploy job is gone');
  for (const [name, re, why] of [
    ['staging', /github\.ref\s*==\s*'refs\/heads\/main'/, 'the main branch'],
    ['production', /startsWith\(\s*github\.ref\s*,\s*'refs\/tags\/v'\s*\)/, 'a v tag'],
  ]) {
    const job = jobs[name];
    if (!job) { t.fail(`There is a ${name} job`, `Add a job called ${name}.`); continue; }
    t.ok(rules.needsOf(job).includes('test'), `${name} waits for test`);
    t.ok(re.test(rules.condition(job)), `${name} runs only for ${why}`, `Its condition is "${rules.condition(job)}".`);
    t.equal(envName(job.environment) ?? null, name, `${name} uses the ${name} environment`);
    t.equal(group(job.concurrency) ?? null, name, `${name} has its own concurrency group`);
    t.ok(!job.concurrency?.['cancel-in-progress'], `A running ${name} deploy is never cancelled`);
  }
}
