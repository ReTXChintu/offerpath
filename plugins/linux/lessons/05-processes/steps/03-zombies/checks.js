const program = `#!/usr/bin/perl
# Sends the newsletter: one child process per batch. It forgets to wait for them.
$0 = 'newsletter';
if (-e '/var/spool/newsletter/batch') {
  unlink '/var/spool/newsletter/batch';
  for my $n (1 .. 7) { my $pid = fork; if (!$pid) { $0 = "send-batch-$n"; exit 0 } }
}
sleep 60 while 1;
`;
const OTHERS = ['shop-api', 'nginx', 'ssh', 'cron'];
let parent;
const pids = {};

export async function setup(m) {
  await m.put('/opt/newsletter/run', program, { mode: '755', owner: 'root' });
  await m.put('/etc/systemd/system/newsletter.service', '[Unit]\nDescription=Newsletter\n\n[Service]\nExecStart=/opt/newsletter/run\n', { owner: 'root' });
  await m.put('/var/spool/newsletter/batch', 'november\n', { owner: 'root' });
  await m.sh('systemctl daemon-reload; systemctl start newsletter; sleep 1');
  parent = (await m.service('newsletter')).pid;
  for (const s of OTHERS) pids[s] = (await m.service(s)).pid;
}

export default async function check(m, t) {
  const said = (await m.read('/home/dev/parent.txt'))?.trim();
  t.equal(said, String(parent), 'parent.txt has the PID of the parent', `It should be one number, the PPID that all the zombies share. You have ${JSON.stringify(said ?? 'no file')}.`);
  await m.sh('sleep 1');
  const zombies = Number(await m.out("ps -eo stat | grep -c '^Z'; true"));
  t.equal(zombies, 0, 'There are no zombies any more', `There are still ${zombies}. A zombie can’t be killed: its parent has to go.`);
  const s = await m.service('newsletter');
  t.ok(s.active === 'active' && s.pid !== parent, 'The service newsletter runs again, with a new process', s.active === 'active' ? 'It still has the same process.' : `It is ${s.active}. Killing the parent alone leaves the service down: restart it.`);
  const touched = [];
  for (const o of OTHERS) if ((await m.service(o)).pid !== pids[o]) touched.push(o);
  t.equal(touched, [], 'No other service was restarted', `Also restarted: ${touched.join(', ')}.`);
}
