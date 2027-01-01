const ROOT = '/run/lab-hosts/backup-1/root';
const THERE = `${ROOT}/srv/backups/site`;

export async function setup(m) {
  await m.put('/home/dev/.ssh/config', 'Host backup\n    HostName backup-1.internal\n    User deploy\n    IdentityFile ~/.ssh/backup_key\n    IdentitiesOnly yes\n    ControlMaster auto\n    ControlPath ~/.ssh/%r@%h\n    ControlPersist 60\n', { mode: '600' });
  await m.put('/home/dev/site/index.html', '<h1>Shop, November</h1>\n');
  await m.put('/home/dev/site/css/main.css', 'body { margin: 0 }\n');
  await m.put('/home/dev/site/.env', 'TOKEN=not-a-real-one\n');
  await m.put('/home/dev/site/.well-known/security.txt', 'Contact: help@shop.test\n');
  await m.put('/home/dev/site/node_modules/left-pad/index.js', 'x\n');
  await m.sh(`chmod 700 /home/dev/.ssh
ssh-keygen -q -t ed25519 -N '' -f /home/dev/.ssh/backup_key; chown dev:dev /home/dev/.ssh/*
install -d -o deploy -g deploy -m 700 ${ROOT}/home/deploy/.ssh
install -o deploy -g deploy -m 600 /home/dev/.ssh/backup_key.pub ${ROOT}/home/deploy/.ssh/authorized_keys
mkdir -p ${THERE}/css
echo '<h1>Shop, October</h1>' > ${THERE}/index.html
echo '<h1>Summer sale</h1>' > ${THERE}/summer-sale.html
echo keep > ${THERE}/uploads.keep
touch -d '10 days ago' ${THERE}/*
chown -R deploy:deploy ${THERE}`);
}

export default async function check(m, t) {
  t.equal(await m.read(`${THERE}/index.html`), '<h1>Shop, November</h1>\n', 'index.html on the backup is the new one',
    (await m.exists(`${THERE}/site/index.html`)) ? 'The pages are in /srv/backups/site/site. That is the slash at the end of the source.' : 'It is still the old page.');
  t.ok(!(await m.exists(`${THERE}/site`)), 'There is no folder site inside site', 'Without a slash at the end of the source, the folder itself is copied.');
  t.ok((await m.exists(`${THERE}/css/main.css`)) && (await m.exists(`${THERE}/.well-known/security.txt`)), 'Subfolders and hidden folders came along');
  t.ok(!(await m.exists(`${THERE}/summer-sale.html`)), 'The deleted page is gone there too', 'summer-sale.html is still on the backup. A mirror also has to delete.');
  const sent = [];
  for (const n of ['node_modules', '.env']) if (await m.exists(`${THERE}/${n}`)) sent.push(n);
  t.equal(sent, [], 'node_modules and .env were not sent', `On the backup: ${sent.join(', ')}.`);
  t.ok(await m.exists(`${THERE}/uploads.keep`), 'uploads.keep survived', 'It was deleted, because it doesn’t exist on your side. Leave it out of the mirror.');
  t.ok((await m.exists('/home/dev/site/.env')) && (await m.exists('/home/dev/site/node_modules')), 'Your own folder is unchanged');
}
