export async function setup(m) {
  await m.sh(`cd /srv/shop/releases && cp -a 2026-10-28 2026-11-06 && echo 1.5.0 > 2026-11-06/VERSION && chown -R deploy:deploy 2026-11-06`);
}

export default async function check(m, t) {
  const link = await m.stat('/srv/shop/current');
  t.equal(link?.type, 'link', '/srv/shop/current is still a symbolic link',
    link ? 'It is a real folder now. Replace the link, don’t copy the files.' : 'There is no /srv/shop/current any more.');
  t.equal(await m.out('readlink -f /srv/shop/current'), '/srv/shop/releases/2026-11-06', 'It points to the release 2026-11-06');
  const extra = await m.out('ls /srv/shop/releases/2026-10-28');
  t.equal(extra, 'VERSION\nbin', 'The old release is as it was', 'There is something new inside releases/2026-10-28: the link was made inside the old folder. That is the trap with a link that already exists.');
  await m.sh('sleep 2');
  const r = await m.http('http://localhost/health');
  t.ok(r.status === 200 && r.body.includes('1.5.0'), 'The app answers with version 1.5.0',
    r.status === 200 ? `It answers ${r.body.trim()}: the running process still has the old code. Restart it after changing the link.` : `The health address answers ${r.status || 'nothing'}. Look at: systemctl status shop-api`);
}
