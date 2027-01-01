const worker = `#!/usr/bin/perl
# Writes the monthly report. On SIGTERM it completes the file and stops.
use strict;
$0 = 'report-worker';
my $dir = '/home/dev/reports';
open my $l, '>', "$dir/report.lock"; print $l $$; close $l;
open my $f, '>', "$dir/report.csv"; select((select($f), $| = 1)[0]);
print $f "day,total\\n1,920\\n2,845\\n";
$SIG{TERM} = sub { print $f "TOTAL,1765\\n"; close $f; unlink "$dir/report.lock"; exit 0 };
sleep 1 while 1;
`;
const mailer = `#!/usr/bin/perl
$0 = 'report-mailer';
sleep 10 while 1;
`;

export async function setup(m) {
  await m.put('/opt/reports/worker', worker, { mode: '755', owner: 'root' });
  await m.put('/opt/reports/mailer', mailer, { mode: '755', owner: 'root' });
  await m.sh('mkdir -p ~/reports; for p in worker mailer; do setsid /opt/reports/$p </dev/null >/dev/null 2>&1 & done; sleep 0.5', { user: 'dev' });
}

export default async function check(m, t) {
  await m.sh('sleep 1');
  const names = (await m.out('ps -eo stat,comm | grep report | grep -v ^Z')).split('\n').map((l) => l.trim().split(/\s+/)[1]);
  t.ok(!names.includes('report-worker'), 'report-worker has stopped', 'It is still running.');
  t.ok(names.includes('report-mailer'), 'report-mailer still runs', 'It is gone too. Did the name you used fit both processes?');
  const text = await m.read('/home/dev/reports/report.csv');
  t.ok(text?.endsWith('TOTAL,1765\n'), 'The report is complete', 'The last line with the total is missing: the worker had no chance to finish. SIGKILL (-9) can’t be caught.');
  t.ok(!(await m.exists('/home/dev/reports/report.lock')), 'The lock is removed', 'report.lock is still there, and the next worker would refuse to start. The worker removes it itself when it is asked politely.');
}
