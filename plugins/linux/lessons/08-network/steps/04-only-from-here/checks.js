export default async function check(m, t) {
  await m.sh('sleep 2');
  const r = await m.sh('ip netns exec backup-1 curl -sS -m 5 http://10.0.0.10:3000/health');
  t.ok(r.out.includes('"ok"'), 'backup-1 reaches the app at 10.0.0.10:3000', `From backup-1: ${r.err.trim() || r.out.trim()}. The app listens on ${await m.out("ss -ltnH 'sport = :3000' | awk '{print $4}'") || 'no address'}.`);
  const site = await m.http('http://localhost/health');
  t.equal(site.status, 200, 'The site still works through nginx', `nginx answers ${site.status}: it connects to 127.0.0.1:3000.`);
  const env = (await m.read('/etc/shop-api/env')) ?? '';
  t.ok(/^HOST=/m.test(env) || !env, 'The setting is in the environment file', 'The next restart must use the new address too.');
}
