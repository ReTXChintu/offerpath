export const main = 'compose.yaml';

export default async function check(ctx, t) {
  const c = await ctx.compose();
  if (!c) return;
  const { rules } = ctx;
  const s = c.data.services ?? {};
  if (!s.api || !s.db) return t.fail('There are api and db services', 'Keep the api and db services.');
  const m = s.migrate;
  if (!m) return t.fail('There is a migrate service', 'Add a service called migrate.');
  t.pass('There is a migrate service');
  t.ok(m.build === '.' || m.build?.context === '.', 'migrate is built from .', 'Build migrate from the same folder as api.');
  const cmd = [].concat(m.command ?? []).join(' ');
  t.ok(/npm run migrate/.test(cmd), 'migrate runs npm run migrate', 'Set its command to npm run migrate.');
  t.equal(rules.envOf(m).DATABASE_URL ?? null, rules.envOf(s.api).DATABASE_URL ?? null, 'migrate has the same DATABASE_URL as api');
  t.equal(rules.dependsOn(m).db?.condition ?? null, 'service_healthy', 'migrate waits until db is healthy');
  t.ok(!m.restart || m.restart === 'no', 'migrate has no restart policy',
    `restart: ${m.restart} on a one-off job starts it again every time it finishes.`);

  const deps = rules.dependsOn(s.api);
  t.equal(deps.migrate?.condition ?? null, 'service_completed_successfully', 'api starts after migrate has finished',
    deps.migrate ? `The condition is ${deps.migrate.condition}${ctx.at(c.line(['services', 'api', 'depends_on', 'migrate']))}: api would start while the migration still runs. Wait for it to complete successfully.` : 'Add migrate to api\'s depends_on.');
  t.equal(deps.db?.condition ?? null, 'service_healthy', 'api still waits for a healthy db');

  const a = s.adminer;
  if (!a) return t.fail('There is an adminer service', 'Add the adminer service.');
  t.ok(String(a.image ?? '').startsWith('adminer:'), 'adminer uses a tagged adminer image', 'Use image adminer:5.');
  t.ok(rules.portsOf(a).some((p) => p.published === '8080' && p.target === '8080'), 'adminer publishes 8080');
  t.ok((a.profiles ?? []).includes('tools'), 'adminer is in the tools profile', 'Add profiles: [tools] to adminer, so it starts only with --profile tools.');
  const always = ['api', 'db', 'migrate'].filter((n) => s[n]?.profiles?.length);
  t.ok(!always.length, 'api, db and migrate always start', `${always.join(', ')} has a profile, so a plain docker compose up skips it.`);
}
