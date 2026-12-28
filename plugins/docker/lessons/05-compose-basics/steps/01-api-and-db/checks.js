export const main = 'compose.yaml';

export default async function check(ctx, t) {
  const c = await ctx.compose();
  if (!c) return;
  const { rules, df } = ctx;
  const { api, db } = c.data.services ?? {};
  if (!api || !db) return t.fail('There are api and db services', 'Keep the two services, api and db.');

  const ports = rules.portsOf(api, c, ['services', 'api', 'ports']);
  const p3000 = ports.find((p) => p.published === '3000' && p.target === '3000');
  t.ok(p3000, 'api publishes port 3000', 'Publish the container port 3000 on host port 3000.');
  if (p3000 && !p3000.long)
    t.ok(p3000.quoted, 'The port mapping is quoted',
      `Quote "3000:3000"${ctx.at(c.line(['services', 'api', 'ports']))}: YAML 1.1 readers turn some unquoted pairs like 22:22 into a number.`);

  const url = rules.envOf(api).DATABASE_URL;
  let host = null;
  try { host = new URL(url).hostname; } catch { /* checked below */ }
  t.equal(host, 'db', 'api reaches the database by its service name',
    host === 'localhost' || host === '127.0.0.1'
      ? `DATABASE_URL points at ${host}${ctx.at(c.line(['services', 'api', 'environment', 'DATABASE_URL']))}, which is the api container itself. Use the service name.`
      : `The host in DATABASE_URL should be db, got ${host ?? 'no valid URL'}.`);

  const img = df.parseImage(db.image);
  t.ok(img.name === 'postgres' && !df.floatingTag(img), 'db uses a pinned Postgres image',
    `"${db.image}"${ctx.at(c.line(['services', 'db', 'image']))} is postgres:latest, which jumps to a new major version one day and your data folder no longer opens. Pin postgres:17-alpine.`);
  t.ok(/^17(\.\d+)*(-alpine|-bookworm|-trixie)?/.test(img.tag ?? ''), 'It is Postgres 17', `Expected a postgres:17 tag, got "${db.image}".`);

  const vols = (db.volumes ?? []).map((v) => (typeof v === 'string'
    ? { source: v.split(':')[0], target: v.split(':')[1] }
    : { source: v.source, target: v.target, type: v.type }));
  const data = vols.find((v) => v.target === '/var/lib/postgresql/data');
  if (!data) t.fail('Postgres keeps its data in a volume', 'Mount a volume at /var/lib/postgresql/data, or the data is lost with the container.');
  else t.ok(data.source === 'pgdata', 'The data is in the named volume pgdata',
    /^[./~]/.test(data.source ?? '') ? `${data.source} is a bind mount (a host folder). Use the named volume pgdata.` : `The volume is "${data.source}". Name it pgdata.`);
  t.ok(c.data.volumes && 'pgdata' in c.data.volumes, 'pgdata is declared under the top-level volumes',
    'Add a top-level volumes key with pgdata under it: Compose creates named volumes from that list.');
}
