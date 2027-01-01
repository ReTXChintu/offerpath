export async function setup(m) {
  await m.sh(`systemctl stop shop-api
cd /srv/shop/releases && cp -a 2026-10-28 2026-09-30 && echo 1.3.2 > 2026-09-30/VERSION
runuser -u deploy -- setsid bash -c 'PORT=3000 exec /srv/shop/releases/2026-09-30/bin/server' </dev/null >/dev/null 2>&1 &
sleep 2; systemctl start shop-api; sleep 12`);
}

export default async function check(m, t) {
  await m.sh('sleep 3');
  const s = await m.service('shop-api');
  t.equal(s.active === 'active' && s.sub, 'running', 'The service shop-api is running', `It is ${s.active} (${s.sub}).`);
  const owner = await m.out("ss -ltnpH 'sport = :3000' | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2");
  t.ok(owner && Number(owner) === s.pid, 'Port 3000 belongs to the service', owner ? `Process ${owner} has it: ${await m.out(`ps -o args= -p ${owner}`)}` : 'Nobody listens on port 3000.');
  const r = await m.http('http://localhost/health');
  t.ok(r.body.includes('1.4.0'), 'Customers get version 1.4.0', `The site answers: ${r.body.trim() || r.status}`);
  t.equal((await m.service('nginx')).active, 'active', 'nginx is still running');
}
