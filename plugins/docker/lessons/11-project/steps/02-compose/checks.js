export const main = 'compose.yaml';

export default async function check(ctx, t) {
  const c = await ctx.compose();
  if (!c) return;
  const { rules, df } = ctx;
  const { api, db } = c.data.services ?? {};
  if (!api) return t.fail('There is an api service');
  if (!db) return t.fail('There is a db service', 'Add a db service with postgres:17-alpine.');
  t.pass('There are api and db services');

  t.ok(api.build === '.' || api.build?.context === '.', 'api is built from .');
  const port = rules.portsOf(api, c, ['services', 'api', 'ports']).find((p) => p.published === '3000' && p.target === '3000');
  t.ok(port && (port.long || port.quoted), 'api publishes "3000:3000", quoted', port ? 'Quote the port mapping.' : 'Publish port 3000.');
  const url = rules.envOf(api).DATABASE_URL ?? '';
  let host = null;
  try { host = new URL(url.replace(/\$\{[^}]*\}/g, 'x')).hostname; } catch { /* below */ }
  t.equal(host, 'db', 'api reaches the database by its service name', host === 'localhost' ? 'localhost is the api container itself. Use db.' : undefined);
  t.ok(rules.interpolations(url).some((i) => i.name === 'POSTGRES_PASSWORD') && !/:\/\/[^:]+:(?!\$\{)[^@]+@/.test(url), 'The URL takes the password from POSTGRES_PASSWORD',
    'Put ${POSTGRES_PASSWORD} in the password part of the URL, not the password itself.');
  t.equal(rules.dependsOn(api).db?.condition ?? null, 'service_healthy', 'api waits until db is healthy');
  t.equal(api.restart ?? null, 'unless-stopped', 'api restarts unless stopped');

  const img = df.parseImage(db.image);
  t.ok(img.name === 'postgres' && /^17/.test(img.tag ?? ''), 'db is postgres 17, pinned', `Use postgres:17-alpine, not "${db.image}".`);
  const env = rules.envOf(db);
  t.ok(env.POSTGRES_USER === 'orders' && env.POSTGRES_DB === 'orders', 'The user and database are orders');
  const pw = rules.interpolations(env.POSTGRES_PASSWORD).find((i) => i.name === 'POSTGRES_PASSWORD');
  t.ok(pw && (pw.op === ':?' || pw.op === '?'), 'A missing password stops Compose', 'Use the ${POSTGRES_PASSWORD:?message} form.');
  const vol = (db.volumes ?? []).map((v) => (typeof v === 'string' ? v : `${v.source}:${v.target}`));
  t.ok(vol.includes('pgdata:/var/lib/postgresql/data') && c.data.volumes && 'pgdata' in c.data.volumes, 'The data is in the named volume pgdata',
    'Mount pgdata at /var/lib/postgresql/data and declare it under the top-level volumes.');
  const test = rules.healthTest(db);
  const hc = db.healthcheck ?? {};
  t.ok(/pg_isready/.test(test) && hc.interval && hc.timeout && hc.retries !== undefined, 'db has a pg_isready healthcheck with timings',
    'Add a healthcheck with pg_isready, interval, timeout and retries.');
}
