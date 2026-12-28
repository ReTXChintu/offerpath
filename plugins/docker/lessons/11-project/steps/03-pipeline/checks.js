export const main = '.github/workflows/cicd.yml';

const group = (c) => (typeof c === 'string' ? c : c?.group);
const envName = (e) => (typeof e === 'string' ? e : e?.name);
const MAIN_PUSH = (s) => /github\.ref\s*==\s*'refs\/heads\/main'/.test(s) && /github\.event_name\s*==\s*'push'/.test(s) && !/\|\|/.test(s);

export default async function check(ctx, t) {
  const w = await ctx.workflow();
  if (!w) return;
  const { rules } = ctx;
  const wf = w.data;
  const on = rules.triggers(wf);
  t.ok([].concat(on.push?.branches ?? []).includes('main') && 'pull_request' in on, 'It runs on pushes to main and on pull requests');
  t.ok(typeof wf.permissions === 'object' && wf.permissions.contents === 'read' && !Object.values(wf.permissions).includes('write'),
    'The default token can only read', 'Add top-level permissions with contents: read.');
  const cg = rules.expressions(group(wf.concurrency)).join(' ');
  t.ok(/github\.workflow/.test(cg) && /github\.ref/.test(cg) && wf.concurrency?.['cancel-in-progress'], 'Outdated runs are cancelled per branch',
    'Add a top-level concurrency group from github.workflow and github.ref, with cancel-in-progress.');
  const floating = Object.values(rules.jobsOf(wf)).flatMap(rules.stepsOf).map(rules.usesOf).filter((u) => u && rules.floatingRef(u.ref));
  t.ok(!floating.length, 'Every action is pinned to a version', `${floating.map((u) => `${u.action}@${u.ref}`).join(', ')} follows a branch.`);

  const { test, image, deploy } = rules.jobsOf(wf);
  if (!test) return t.fail('There is a test job');
  const pg = test.services?.postgres;
  t.ok(pg && /^postgres:\d/.test(String(pg.image ?? pg)), 'test has a postgres:17 service container', 'Add services with a postgres entry (image postgres:17) to the test job.');
  if (pg && typeof pg === 'object') {
    t.ok(pg.env?.POSTGRES_PASSWORD, 'The service sets POSTGRES_PASSWORD', 'The postgres image does not start without a password.');
    t.ok((pg.ports ?? []).map(String).some((p) => /^5432:5432$/.test(p)), 'The service publishes 5432');
    t.ok(/--health-cmd\s+["']?pg_isready/.test(String(pg.options ?? '')), 'GitHub waits until Postgres is healthy', 'Add --health-cmd pg_isready to options.');
  }
  const steps = rules.stepsOf(test);
  const node = rules.stepIndex(test, 'actions/setup-node');
  t.ok(node > rules.stepIndex(test, 'actions/checkout') && steps[node]?.with?.cache === 'npm', 'test checks out and sets up Node with the npm cache');
  const ci = rules.runIndex(test, /\bnpm\s+ci\b/);
  const run = rules.runIndex(test, /\bnpm\s+(run\s+)?test\b/);
  t.ok(ci > node && run > ci, 'npm ci, then npm test');
  t.ok(/localhost:5432/.test(String(steps[run]?.env?.DATABASE_URL ?? test.env?.DATABASE_URL ?? '')), 'The tests reach Postgres on localhost:5432',
    'Give npm test a DATABASE_URL env on localhost:5432 (the service is mapped to the runner).');

  if (!image) return t.fail('There is an image job');
  t.ok(rules.needsOf(image).includes('test'), 'image waits for test');
  t.ok(image.permissions?.packages === 'write' && image.permissions?.contents === 'read', 'image can write packages');
  const isteps = rules.stepsOf(image);
  const bp = rules.stepIndex(image, 'docker/build-push-action');
  const login = isteps[rules.stepIndex(image, 'docker/login-action')]?.with ?? {};
  t.ok(rules.stepIndex(image, 'docker/setup-buildx-action') >= 0 && login.registry === 'ghcr.io' && /secrets\.GITHUB_TOKEN/.test(String(login.password ?? '')),
    'Buildx and a ghcr.io login with GITHUB_TOKEN');
  const b = isteps[bp]?.with ?? {};
  const push = String(b.push ?? '');
  t.ok(bp >= 0 && (MAIN_PUSH(push) || /github\.event_name\s*!=\s*'pull_request'/.test(push)), 'The image is pushed only for real commits',
    'Set push to an expression that is false for pull requests.');
  t.ok(/github\.sha/.test(String(b.tags ?? '')), 'The image is tagged with the commit SHA', 'Add a tag that ends with the github.sha expression.');

  if (!deploy) return t.fail('There is a deploy job');
  t.ok(rules.needsOf(deploy).includes('image'), 'deploy waits for image');
  t.ok(MAIN_PUSH(rules.condition(deploy)), 'deploy runs only for a push to main', `Its condition is "${rules.condition(deploy)}".`);
  t.equal(envName(deploy.environment) ?? null, 'production', 'deploy uses the production environment');
  t.ok(group(deploy.concurrency) === 'production' && !deploy.concurrency?.['cancel-in-progress'], 'Deploys never overlap or get cancelled');
  const dsteps = rules.stepsOf(deploy);
  const script = dsteps.find((s) => /deploy\.sh/.test(s.run ?? ''));
  const env = { ...(deploy.env ?? {}), ...(script?.env ?? {}) };
  t.ok(script && !rules.expressions(script.run).some((e) => /secrets\./.test(e)) && /secrets\.DEPLOY_KEY/.test(String(env.DEPLOY_KEY ?? '')),
    'DEPLOY_KEY reaches the script through env');
  t.ok(/github\.sha/.test(String(env.IMAGE ?? '')), 'The deploy uses the image with the same SHA', 'Set IMAGE to the image name with the github.sha tag.');
}
