let before;

export async function setup(m) {
  await m.put(
    '/opt/importer/run',
    `#!/usr/bin/perl
$0 = 'importer';
open my $log, '>>', '/var/log/importer/trace.log' or die;
select((select($log), $| = 1)[0]);
while (1) { print $log "waiting for files\\n"; sleep 30 }
`,
    { mode: '755', owner: 'root' },
  );
  await m.put('/etc/systemd/system/importer.service', '[Unit]\nDescription=File importer\n\n[Service]\nExecStart=/opt/importer/run\n', { owner: 'root' });
  await m.sh(`mkdir -p /var/log/importer; systemctl daemon-reload; systemctl start importer; sleep 1
fallocate -l $(( ($(df --output=avail -k / | tail -1) - 300) * 1024 )) /var/log/importer/trace.log
rm /var/log/importer/trace.log`);
  before = Number(await m.out('df --output=avail -k / | tail -1'));
}

export default async function check(m, t) {
  const avail = Number(await m.out('df --output=avail -k / | tail -1'));
  t.ok(avail > before + 50_000, 'The space is free again', `There are ${avail} KB free, as before. Deleting names doesn’t help: find the process that still has the file open.`);
  const s = await m.service('importer');
  t.equal(s.active, 'active', 'The service importer is running', `It is ${s.active}.`);
}
