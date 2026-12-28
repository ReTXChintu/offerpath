export const main = '.github/workflows/cicd.yml';

const envName = (e) => (typeof e === 'string' ? e : e?.name);
const group = (c) => (typeof c === 'string' ? c : c?.group);

export default async function check(ctx, t) {
  const w = await ctx.workflow();
  if (!w) return;
  const { rules } = ctx;
  const jobs = rules.jobsOf(w.data);
  const job = jobs.deploy;
  if (!job || !jobs.test) return t.fail('There are test and deploy jobs', 'Keep the test and deploy jobs.');
  t.ok(rules.needsOf(job).includes('test'), 'deploy waits for test',
    'Without needs, deploy starts at the same time as test and ships code whose tests may fail.');
  const cond = rules.condition(job);
  t.ok(/github\.ref\s*==\s*'refs\/heads\/main'|github\.ref_name\s*==\s*'main'/.test(cond), 'It deploys only main',
    cond ? `The condition "${cond}"${ctx.at(w.line(['jobs', 'deploy', 'if']))} does not check for the main branch.` : 'Add an if that checks for the main branch.');
  t.ok(/github\.event_name\s*==\s*'push'/.test(cond) && !/\|\|/.test(cond), 'It deploys only on a push',
    'A pull request from main\'s branch name could match too. Check that the event name is push, joined with &&.');
  t.equal(envName(job.environment) ?? null, 'production', 'It uses the production environment',
    'Add environment with name production: its reviewers and secrets apply to this job.');
  t.equal(job.environment?.url ?? null, 'https://api.example.com', 'The environment has its url');
  t.equal(group(job.concurrency) ?? null, 'production', 'Deploys share the group production');
  t.ok(!job.concurrency?.['cancel-in-progress'], 'A running deploy is never cancelled');
  const steps = rules.stepsOf(job);
  const inline = steps.findIndex((s) => rules.expressions(s.run).some((e) => /secrets\./.test(e)));
  t.ok(inline < 0, 'The secret is not in the script text',
    `The script${ctx.at(w.line(['jobs', 'deploy', 'steps', inline, 'run']))} has the secret in its text. Pass it through env.`);
  t.ok(steps.some((s) => Object.values(s.env ?? {}).some((v) => /secrets\.DEPLOY_KEY/.test(String(v)))), 'DEPLOY_KEY arrives through env',
    'Give the deploy step an env entry DEPLOY_KEY with the secret.');
}
