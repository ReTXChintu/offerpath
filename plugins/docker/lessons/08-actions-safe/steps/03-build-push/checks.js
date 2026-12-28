export const main = '.github/workflows/release.yml';

const ACTIONS = ['docker/setup-buildx-action', 'docker/login-action', 'docker/metadata-action', 'docker/build-push-action'];

export default async function check(ctx, t) {
  const w = await ctx.workflow();
  if (!w) return;
  const { rules } = ctx;
  const job = rules.jobsOf(w.data).image;
  if (!job) return t.fail('There is an image job', 'Keep the job called image.');
  const perms = job.permissions ?? w.data.permissions ?? {};
  t.ok(typeof perms === 'object' && perms.packages === 'write' && perms.contents === 'read', 'The job can read the code and write packages',
    'Give the image job permissions: contents read and packages write (pushing to ghcr.io needs packages write).');

  const steps = rules.stepsOf(job);
  const idx = Object.fromEntries(ACTIONS.map((a) => [a, rules.stepIndex(job, a)]));
  const missing = ACTIONS.filter((a) => idx[a] < 0);
  t.ok(!missing.length, 'The four Docker actions are used', `Missing: ${missing.join(', ')}.`);
  const floating = steps.map(rules.usesOf).filter((u) => u && rules.floatingRef(u.ref));
  t.ok(!floating.length, 'Every action is pinned to a version', `${floating.map((u) => `${u.action}@${u.ref}`).join(', ')} follows a branch.`);
  const manual = steps.find((s) => /\bdocker\s+(login|push)\b/.test(s.run ?? ''));
  t.ok(!manual, 'No docker login or push by hand', 'Remove the docker commands: the actions do it, and a password on the command line can leak.');
  if (missing.length) return;

  const order = ACTIONS.map((a) => idx[a]);
  t.ok(order.every((v, i) => !i || v > order[i - 1]), 'They run in order: Buildx, login, metadata, build',
    'The build reads the tags from metadata, and the push needs the login: keep the order of the table.');

  const login = steps[idx['docker/login-action']].with ?? {};
  t.equal(login.registry ?? null, 'ghcr.io', 'The login is to ghcr.io');
  t.ok(/github\.actor/.test(String(login.username ?? '')), 'The username is github.actor');
  t.ok(/secrets\.GITHUB_TOKEN/.test(String(login.password ?? '')), 'The password is the built-in GITHUB_TOKEN',
    `The password is "${login.password ?? ''}". Use secrets.GITHUB_TOKEN: it expires with the run, so no long-lived password to leak.`);

  const metaStep = steps[idx['docker/metadata-action']];
  t.ok(metaStep.id === 'meta' && /ghcr\.io\/\$\{\{\s*github\.repository\s*\}\}/.test(String(metaStep.with?.images ?? '')), 'metadata-action has the id meta and the ghcr.io image',
    'Give the metadata step id: meta and images: ghcr.io/ with the github.repository expression.');

  const b = steps[idx['docker/build-push-action']].with ?? {};
  const push = String(b.push ?? '');
  t.ok(/github\.event_name\s*!=\s*'pull_request'|github\.ref\s*==\s*'refs\/heads\/main'/.test(push), 'It pushes only when the event is not a pull request',
    b.push === true ? 'push: true pushes the image of every pull request too.' : 'Set push to an expression that is true only when the event is not a pull request.');
  t.ok(/steps\.meta\.outputs\.tags/.test(String(b.tags ?? '')), 'The tags come from meta', 'Set tags to the tags output of the meta step.');
  t.ok(/steps\.meta\.outputs\.labels/.test(String(b.labels ?? '')), 'The labels come from meta');
  t.ok(/type=gha/.test(String(b['cache-from'] ?? '')) && /type=gha/.test(String(b['cache-to'] ?? '')), 'The layer cache uses gha both ways',
    'Add cache-from and cache-to with type=gha (and mode=max on cache-to, to keep every layer).');
}
