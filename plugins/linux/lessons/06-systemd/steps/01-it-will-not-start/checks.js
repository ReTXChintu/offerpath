export async function setup(m) {
  await m.sh("echo 'DATABASE_HOST=db-1' >> /etc/shop-api/env; systemctl restart shop-api; sleep 3");
}

export default async function check(m, t) {
  await m.sh('sleep 3');
  const env = (await m.read('/etc/shop-api/env')) ?? '';
  const set = Object.fromEntries(env.split('\n').filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));
  const s = await m.service('shop-api');
  t.equal(s.active === 'active' && s.sub, 'running', 'shop-api is running', `It is ${s.active} (${s.sub}). Read the last lines of its log.`);
  const r = await m.http('http://localhost/health');
  t.equal(r.status, 200, 'The site answers through nginx');
  t.equal(set.DATABASE_HOST, 'db-1', 'The app still uses the database db-1');
  const pid = s.pid || 0;
  const inside = await m.out(`tr '\\0' '\\n' < /proc/${pid}/environ | grep ^DATABASE_PASSWORD=`);
  t.equal(inside, 'DATABASE_PASSWORD=lab-secret', 'The running app has the right password');
}
