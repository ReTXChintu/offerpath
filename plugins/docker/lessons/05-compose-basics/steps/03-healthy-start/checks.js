export const main = 'compose.yaml';

/** Shared by the step and its variant: a healthcheck test, its timings, and depends_on. */
export function healthy(ctx, t, c, name, re, tool) {
  const { rules } = ctx;
  const svc = c.data.services[name];
  const test = rules.healthTest(svc);
  if (!test) return t.fail(`${name} has a healthcheck`, `Add a healthcheck to ${name} that runs ${tool}.`);
  t.ok(re.test(test), `${name}'s healthcheck runs ${tool}`, `The test is "${test}"${ctx.at(c.line(['services', name, 'healthcheck', 'test']))}. Use ${tool}.`);
  const hc = svc.healthcheck;
  const missing = ['interval', 'timeout', 'retries'].filter((k) => hc[k] === undefined);
  t.ok(!missing.length, `${name}'s healthcheck has interval, timeout and retries`, `Add ${missing.join(', ')} to the healthcheck.`);
  const shellVar = /(^|[^$])\$\{?[A-Z_]+/.exec(test);
  t.ok(!shellVar, 'Variables are left to the container',
    `Compose replaces ${shellVar?.[0].trim()} with a value from your own shell when it reads the file. Write $$ to let the container expand it, or write the value.`);
}

export function waitsFor(ctx, t, c, from, name) {
  const dep = ctx.rules.dependsOn(c.data.services[from])[name];
  t.equal(dep?.condition ?? null, 'service_healthy', `${from} waits until ${name} is healthy`,
    !dep ? `${from} does not depend on ${name}.` : `The condition is ${dep.condition}${ctx.at(c.line(['services', from, 'depends_on']))}, which only waits for the container to start. Use service_healthy.`);
}

export default async function check(ctx, t) {
  const c = await ctx.compose();
  if (!c) return;
  const { api, db } = c.data.services ?? {};
  if (!api || !db) return t.fail('There are api and db services', 'Keep the two services, api and db.');
  healthy(ctx, t, c, 'db', /\bpg_isready\b.*-U\s*\S+|--username/, 'pg_isready -U app');
  waitsFor(ctx, t, c, 'api', 'db');
  t.equal(api.restart ?? null, 'unless-stopped', 'api restarts unless stopped',
    'Add restart: unless-stopped to api, so a crash or a Docker restart brings it back.');
}
