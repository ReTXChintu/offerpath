export const lab = { file: '/home/dev/.ssh/config', mode: '600' };

const OTHER = '/run/lab-hosts/backup-1/root/home/deploy/.ssh';

export async function setup(m) {
  await m.sh(`install -d -o dev -g dev -m 700 /home/dev/.ssh
ssh-keygen -q -t ed25519 -N '' -C backup -f /home/dev/.ssh/backup_key
ssh-keygen -q -t ed25519 -N '' -C private -f /home/dev/.ssh/id_ed25519; chown dev:dev /home/dev/.ssh/*
install -d -o deploy -g deploy -m 700 ${OTHER}
install -o deploy -g deploy -m 600 /home/dev/.ssh/backup_key.pub ${OTHER}/authorized_keys`);
}

export default async function check(m, t) {
  const settings = async (name) => {
    const r = await m.sh(`ssh -G ${name}`, { user: 'dev' });
    if (r.code !== 0) return { error: r.err.trim() };
    const s = { keys: [] };
    for (const l of r.out.split('\n')) {
      const [k, ...v] = l.split(' ');
      if (k === 'identityfile') s.keys.push(v.join(' '));
      else s[k] = v.join(' ');
    }
    return s;
  };
  const backup = await settings('backup');
  if (!t.ok(!backup.error, 'ssh can read the file', backup.error)) return;
  const go = await m.sh('ssh -o BatchMode=yes backup "whoami; hostname"', { user: 'dev' });
  m.show(`$ ssh backup "whoami; hostname"\n${go.out}${go.err}`);
  t.equal(go.out.trim(), 'deploy\nbackup-1', '`ssh backup` logs in to backup-1 as deploy', `ssh says: ${(go.err || go.out).trim().slice(0, 300)}`);
  t.ok(backup.hostname === 'backup-1.internal', 'It goes to backup-1.internal', `It goes to ${backup.hostname}.`);
  const files = await settings('files');
  t.ok(files.hostname === 'files.internal' && files.user === 'deploy', '`ssh files` goes to files.internal as deploy', `It goes to ${files.hostname} as ${files.user}.`);
  const only = (s) => s.identitiesonly === 'yes' && s.keys.length === 1 && /backup_key$/.test(s.keys[0]);
  t.ok(only(backup) && only(files), 'Both offer only the key backup_key', `backup: ${backup.keys.join(', ')} (identitiesonly ${backup.identitiesonly}); files: ${files.keys.join(', ')} (identitiesonly ${files.identitiesonly}).`);
}
