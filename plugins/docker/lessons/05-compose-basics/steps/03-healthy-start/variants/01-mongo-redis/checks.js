export const main = 'compose.yaml';

function healthy(ctx, t, c, name, re, tool) {
  const svc = c.data.services[name];
  const test = ctx.rules.healthTest(svc);
  if (!test) return t.fail(`${name} has a healthcheck`, `Add a healthcheck to ${name} that runs ${tool}.`);
  t.ok(re.test(test), `${name}'s healthcheck runs ${tool}`, `The test is "${test}". Use ${tool}.`);
  const missing = ['interval', 'timeout', 'retries'].filter((k) => svc.healthcheck[k] === undefined);
  t.ok(!missing.length, `${name}'s healthcheck has interval, timeout and retries`, `Add ${missing.join(', ')}.`);
}

export default async function check(ctx, t) {
  const c = await ctx.compose();
  if (!c) return;
  const s = c.data.services ?? {};
  if (!s.api || !s.mongo || !s.redis) return t.fail('There are api, mongo and redis services');
  healthy(ctx, t, c, 'mongo', /\bmongosh\b.*ping/, 'mongosh with a ping');
  healthy(ctx, t, c, 'redis', /\bredis-cli\b.*\bping\b/, 'redis-cli ping');
  const deps = ctx.rules.dependsOn(s.api);
  for (const n of ['mongo', 'redis'])
    t.equal(deps[n]?.condition ?? null, 'service_healthy', `api waits until ${n} is healthy`,
      deps[n] ? `The condition is ${deps[n].condition}. Use service_healthy.` : `api does not depend on ${n}.`);
}
