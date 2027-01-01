export async function setup(m) {
  await m.sh('chmod 700 /srv/shop/releases; chmod 750 /srv/reports 2>/dev/null; systemctl restart shop-api; sleep 12');
}

export default async function check(m, t) {
  await m.sh('sleep 3');
  const r = await m.http('http://localhost/health');
  t.equal(r.status, 200, 'The site works', `It answers ${r.status || r.error}.`);
  const s = await m.service('shop-api');
  t.ok(s.sub === 'running' && s.pid && (await m.out(`ps -o user= -p ${s.pid}`)) === 'shop', 'shop-api runs as the user shop', `It is ${s.active} (${s.sub}), with the user ${s.user || 'root'} in its unit.`);
  const open = (await m.out("find /srv/shop ! -type l \\( -perm -o+w -o \\( -perm -g+w ! -group deploy \\) -o ! -user deploy \\)")).split('\n').filter(Boolean);
  t.equal(open, [], 'Only deploy can change the releases', `More open than before: ${open.slice(0, 4).join(', ')}.`);
  const env = await m.stat('/etc/shop-api/env');
  t.ok(env && /0$/.test(env.mode), 'The environment file is not readable for everyone', `Its mode is ${env?.mode}.`);
}
