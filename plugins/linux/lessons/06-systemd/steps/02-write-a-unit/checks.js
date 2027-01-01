export const lab = { file: '/etc/systemd/system/worker.service', owner: 'root' };

const program = `#!/usr/bin/perl
$| = 1;
unless ($ENV{QUEUE}) { print "error: QUEUE is not set\\n"; exit 1 }
print "worker for the queue $ENV{QUEUE} is ready\\n";
$SIG{TERM} = sub { print "stopping\\n"; exit 0 };
sleep 1 while 1;
`;

export async function setup(m) {
  await m.sh('useradd -r -s /usr/sbin/nologin worker');
  await m.put('/opt/worker/run', program, { mode: '755', owner: 'root' });
  await m.put('/etc/worker.env', 'QUEUE=emails\n', { owner: 'root' });
}

export default async function check(m, t) {
  await m.sh('systemctl daemon-reload');
  const verify = await m.sh('systemd-analyze verify worker.service 2>&1 | grep -i worker.service');
  t.equal(verify.out.trim(), '', 'systemd can read the file without a complaint', `It says: ${verify.out.trim().slice(0, 300)}`);
  await m.sh('systemctl enable worker; systemctl start worker; sleep 1');
  const s = await m.service('worker');
  const log = await m.out('journalctl -u worker -o cat -n 12 --no-pager');
  m.show(`$ systemctl enable --now worker\n$ journalctl -u worker -o cat -n 12\n${log}`);
  if (!t.equal(s.active === 'active' && s.sub, 'running', 'The worker runs', `It is ${s.active} (${s.sub}). Its log: ${log.split('\n').slice(-3).join(' / ')}`)) return;
  t.equal(await m.out(`ps -o user= -p ${s.pid}`), 'worker', 'It runs as the user worker');
  t.ok(log.includes('queue emails'), 'It has the variables from /etc/worker.env');
  t.ok(s.enabled, 'It starts at boot', 'systemctl enable had nothing to do: the [Install] section says for which target it starts.');
  t.ok(/network/.test(await m.out('systemctl show -p After --value worker')), 'It starts after the network', 'The order is missing in the [Unit] section.');
  await m.sh(`kill -9 ${s.pid}; sleep 3`);
  const soon = await m.service('worker');
  await m.sh('sleep 4');
  const later = await m.service('worker');
  if (t.ok(later.sub === 'running' && later.pid !== s.pid, 'After a crash it starts again', `7 seconds after the process was killed the service is ${later.active} (${later.sub}).`))
    t.ok(soon.sub !== 'running', 'It waits 5 seconds before that', 'It was back in less than 3 seconds. The pause has its own setting.');
  await m.sh('systemctl stop worker; sleep 7');
  t.equal((await m.service('worker')).active, 'inactive', 'After systemctl stop it stays down');
}
