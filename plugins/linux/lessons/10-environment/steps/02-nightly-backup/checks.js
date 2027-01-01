const script = `#!/bin/bash
# Saves the shop's database into ~/backups/<date>.sql
echo "backup started $(date +%FT%T)"
if ! dump-shop > "/home/dev/backups/$(date +%F).sql"; then
  echo 'backup FAILED' >&2
  rm -f "/home/dev/backups/$(date +%F).sql"
  exit 1
fi
echo 'skipped 1 locked table' >&2
echo 'backup done'
`;

export async function setup(m) {
  await m.put('/home/dev/bin/backup', script, { mode: '755' });
  await m.put('/usr/local/bin/dump-shop', "#!/bin/bash\necho 'CREATE TABLE orders (id int);'\n", { mode: '755', owner: 'root' });
  await m.put('/home/dev/first.cron', '30 2 * * * bin/backup\n');
  await m.sh('mkdir -p ~/backups; crontab ~/first.cron; rm ~/first.cron', { user: 'dev' });
}

export default async function check(m, t) {
  const table = await m.out('crontab -l -u dev');
  const jobs = table.split('\n').filter((l) => l.trim() && !/^\s*(#|\w+\s*=)/.test(l));
  if (!t.ok(jobs.length, 'dev has a crontab', 'The table is empty: crontab -l shows no job.')) return;
  t.equal(await m.read('/home/dev/bin/backup'), script, 'The script itself is unchanged');
  await m.sh('rm -f /home/dev/backups/*; date -s "2026-11-07 02:28:30" >/dev/null; sleep 61', { seconds: 400 });
  const early = await m.out('ls /home/dev/backups');
  await m.sh('sleep 125', { seconds: 400 });
  const files = await m.out('ls /home/dev/backups');
  const log = (await m.read('/home/dev/backup.log')) ?? '';
  m.show(`(Saturday, 02:31)\n$ ls ~/backups\n${files}\n$ tail ~/backup.log\n${log.split('\n').slice(-6).join('\n')}`);
  t.equal(early, '', 'Nothing runs before 02:30', 'There was a backup at 02:29 already.');
  t.ok(files.includes('2026-11-07.sql'), 'After 02:30 there is a backup', `There is none. The log says: ${log.trim().split('\n').slice(-2).join(' / ') || 'nothing, or there is no log'}.`);
  t.ok((await m.read('/home/dev/backups/2026-11-07.sql'))?.includes('CREATE TABLE'), 'The backup has content');
  t.ok(/started 2026-11-07T02:30/.test(log), 'The output is in ~/backup.log', 'backup.log has no line from this run.');
  t.ok(log.includes('skipped 1 locked table'), 'The errors are in ~/backup.log too', 'The message that the script writes to stderr is missing.');
}
