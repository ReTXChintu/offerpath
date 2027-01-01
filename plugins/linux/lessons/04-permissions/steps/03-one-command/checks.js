export default async function check(m, t) {
  const s = await m.stat('/etc/sudoers.d/deploy');
  if (!t.ok(s, 'The file /etc/sudoers.d/deploy exists', 'There is no such file. Did the redirect fail with "Permission denied"?')) return;
  const valid = await m.sh('visudo -c');
  t.ok(valid.code === 0, 'All sudo rules are valid', `visudo says: ${`${valid.out}${valid.err}`.trim().slice(0, 300)}`);
  t.ok(s.mode === '440' && s.owner === 'root', 'It belongs to root and has the mode 440', `It belongs to ${s.owner} and has the mode ${s.mode}.`);
  const as = (cmd) => m.sh(`sudo -n ${cmd}`, { user: 'deploy' });
  const before = (await m.service('shop-api')).pid;
  const ok = await as('systemctl restart shop-api');
  t.ok(ok.code === 0 && (await m.service('shop-api')).pid !== before, 'deploy can restart shop-api without a password', `sudo says: ${ok.err.trim() || 'nothing, but the service did not restart'}`);
  const tries = ['systemctl restart nginx', 'systemctl stop shop-api', 'cat /etc/shadow', 'bash -c true'];
  const open = [];
  for (const cmd of tries) if ((await as(cmd)).code === 0) open.push(cmd);
  t.equal(open, [], 'deploy may do nothing else', `These work too: ${open.join('; ')}. Name the exact command with its arguments in the rule.`);
}
