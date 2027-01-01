export const lab = { file: '/home/dev/deploy.sh' };

const R = '/srv/shop/releases';

export async function setup(m) {
  await m.sh(`cd ${R}
for old in 2026-09-12:1.2.0 2026-10-09:1.3.2; do cp -a 2026-10-28 "\${old%:*}"; echo "\${old#*:}" > "\${old%:*}/VERSION"; done
mkdir -p /home/dev/incoming; cd /home/dev/incoming
for new in 2026-11-06:1.5.0 2026-11-13:1.6.0 2026-11-20:1.7.0; do cp -r ${R}/2026-10-28 "\${new%:*}"; echo "\${new#*:}" > "\${new%:*}/VERSION"; done
# 1.6.0 ends at once; 1.7.0 starts, but answers every request with an error.
printf '#!/bin/bash\\necho "error: Cannot find module ./config" ; exit 1\\n' > 2026-11-13/bin/server
sed -i 's/reply(\\$c, 200, qq/reply($c, 503, qq/' 2026-11-20/bin/server
mkdir 2026-12-01; chown -R dev:dev /home/dev/incoming`);
}

export default async function check(m, t) {
  const live = async () => (await m.out('readlink -f /srv/shop/current')).replace(`${R}/`, '');
  const site = async () => /"version":"([^"]*)"/.exec((await m.http('http://localhost/health')).body)?.[1] ?? 'nothing';
  const releases = async () => (await m.out(`ls ${R}`)).split('\n');
  const START = ['2026-09-12', '2026-10-09', '2026-10-28'];

  const usage = await m.run('');
  t.ok(usage.code === 2 && usage.err.trim(), 'Without an argument: usage on stderr and exit code 2', `exit code ${usage.code}, stderr ${JSON.stringify(usage.err.slice(0, 120))}`);
  for (const [what, arg] of [['A folder that doesn’t exist', 'nope'], ['A folder without VERSION', '2026-12-01']]) {
    const r = await m.run(`/home/dev/incoming/${arg}`);
    t.ok(r.code === 1 && r.err.trim() && (await live()) === '2026-10-28' && (await releases()).join() === START.join(), `${what}: exit code 1, and nothing changes`, `exit code ${r.code}; live: ${await live()}; releases: ${(await releases()).join(', ')}`);
  }

  for (const [arg, version, what] of [['2026-11-13', '1.6.0', 'A release that crashes'], ['2026-11-20', '1.7.0', 'A release that answers with errors']]) {
    const r = await m.run(`/home/dev/incoming/${arg}`);
    t.ok(r.code === 1, `${what}: exit code 1`, `The exit code is ${r.code}, so the pipeline would be ${r.code ? 'red, but not with the code you promised' : 'green'}.`);
    t.ok((await live()) === '2026-10-28' && (await site()) === '1.4.0', `${what}: the old version is live again`, `The link points to ${await live()}, and the site answers with ${await site()} instead of 1.4.0 (${version} is broken).`);
  }
  const kept = START.filter((r) => r !== '2026-09-12');
  const now = await releases();
  t.ok(kept.every((r) => now.includes(r)), 'The good releases are still there after the failures', `Left: ${now.join(', ')}.`);

  // The broken folders may have stayed or not; for the last part they are gone.
  await m.sh(`rm -rf ${R}/2026-11-13 ${R}/2026-11-20; mkdir -p ${R}; cd ${R}; [ -d 2026-09-12 ] || cp -a 2026-10-28 2026-09-12; systemctl reset-failed shop-api; systemctl restart shop-api; sleep 2`);
  const good = await m.run('/home/dev/incoming/2026-11-06');
  t.ok(good.code === 0, 'A good release: exit code 0', `The exit code is ${good.code}. ${good.err.trim().split('\n').at(-1)}`);
  t.ok((await live()) === '2026-11-06' && (await site()) === '1.5.0', 'A good release is live', `The link points to ${await live()}, and the site answers with ${await site()}.`);
  t.equal(await releases(), ['2026-10-09', '2026-10-28', '2026-11-06'], 'Only the three newest releases stay');
  const again = await m.run('/home/dev/incoming/2026-11-06');
  t.ok(again.code === 1 && (await site()) === '1.5.0', 'The same release a second time: exit code 1, and the site goes on', `exit code ${again.code}; the site answers with ${await site()}.`);
}
