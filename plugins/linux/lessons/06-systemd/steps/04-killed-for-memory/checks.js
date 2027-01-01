const UNIT = `# Installed by the package "thumbs".
[Unit]
Description=Preview pictures

[Service]
ExecStart=/opt/thumbs/run
Restart=always
RestartSec=3
StartLimitIntervalSec=0
MemoryMax=20M
MemorySwapMax=0
`;
const FILE = '/usr/lib/systemd/system/thumbs.service';
const MB = 1048576;

export async function setup(m) {
  await m.put(
    '/opt/thumbs/run',
    `#!/usr/bin/perl
$| = 1;
$0 = 'thumbs';
print "loading 900 pictures\\n";
my @p; for (1 .. 36) { push @p, 'x' x 1048576; select undef, undef, undef, 0.02 }
print "all pictures loaded, making previews\\n";
sleep 60 while 1;
`,
    { mode: '755', owner: 'root' },
  );
  await m.put(FILE, UNIT, { owner: 'root' });
  await m.sh('systemctl daemon-reload; systemctl start thumbs; sleep 9');
}

export default async function check(m, t) {
  t.equal(await m.read(FILE), UNIT, 'The package’s unit file is unchanged', 'The next update of the package would overwrite your change. Put it in a drop-in under /etc.');
  const limit = await m.out('systemctl show -p MemoryMax --value thumbs');
  t.ok(Number(limit) >= 76e6 && Number(limit) <= 84 * MB, 'The limit in force is 80 MB',
    limit === 'infinity' ? 'There is no limit at all now: one leak could take the whole server down.' : `It is ${(Number(limit) / MB).toFixed(0)} MB. Did systemd read its files again?`);
  const before = (await m.service('thumbs')).restarts;
  await m.sh('sleep 12');
  const s = await m.service('thumbs');
  t.ok(s.sub === 'running' && s.restarts === before, 'thumbs stays up', `It is ${s.active} (${s.sub}) and was restarted ${s.restarts - before} times in 12 seconds.`);
  const over = await m.out('ls /etc/systemd/system/thumbs.service.d/ 2>/dev/null');
  t.ok(/\.conf$/m.test(over) && !(await m.exists('/etc/systemd/system/thumbs.service')), 'The change is a drop-in', 'Expected a .conf file in /etc/systemd/system/thumbs.service.d/, not a full copy of the unit.');
}
