export async function setup(m) {
  await m.sh(`ssh-keygen -q -t ed25519 -N '' -C 'ci pipeline' -f /home/dev/ci_key; chown dev:dev /home/dev/ci_key*
mkdir -p /root/lab; ssh-keygen -q -t ed25519 -N '' -C 'mira laptop' -f /root/lab/mira
install -d -o deploy -g deploy -m 777 /home/deploy/.ssh
install -o deploy -g deploy -m 666 /root/lab/mira.pub /home/deploy/.ssh/authorized_keys
cp /home/dev/ci_key /root/lab/ci; chmod 600 /root/lab/ci`);
}

export default async function check(m, t) {
  const login = (key) => m.sh(`ssh -o BatchMode=yes -o IdentitiesOnly=yes -i /root/lab/${key} deploy@localhost whoami`);
  const ci = await login('ci');
  const why = await m.out("journalctl -u ssh -n 12 --no-pager -o cat | grep -iE 'refused|bad owner|denied' | tail -1");
  t.ok(ci.out.trim() === 'deploy', 'The pipeline’s key gets in as deploy', `ssh says: ${ci.err.trim().split('\n').at(-1)}${why ? ` And the server’s log: ${why}` : ''}`);
  const mira = await login('mira');
  t.ok(mira.out.trim() === 'deploy', 'The colleague’s key still gets in', 'It doesn’t. Is the old line still in authorized_keys?');
  const dir = await m.stat('/home/deploy/.ssh');
  const file = await m.stat('/home/deploy/.ssh/authorized_keys');
  t.ok(dir?.owner === 'deploy' && dir.mode === '700', 'The folder .ssh belongs to deploy and has the mode 700', `It belongs to ${dir?.owner} and has the mode ${dir?.mode}.`);
  t.ok(file?.owner === 'deploy' && /^[0-7]00$/.test(file.mode), 'Only deploy can read and change authorized_keys', `It belongs to ${file?.owner} and has the mode ${file?.mode}.`);
}
