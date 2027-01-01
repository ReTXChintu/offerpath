export async function setup(m) {
  await m.put(
    '/home/dev/bin/import',
    `#!/bin/bash
# Imports 1800 files, one every two seconds.
echo 'import: no index found, making one' >&2
for i in $(seq 1800); do
  echo "imported file $i"
  sleep 2
done
`,
  );
  await m.sh('chmod 755 /home/dev/bin/import');
}

export default async function check(m, t) {
  const pid = (await m.read('/home/dev/import.pid'))?.trim();
  const alive = async () => /bin\/import/.test(await m.out(`ps -o args= -p ${Number(pid) || 0}`));
  if (!t.ok(/^\d+$/.test(pid ?? ''), 'import.pid has a process ID', `It has: ${JSON.stringify(pid ?? 'nothing, the file is missing')}.`)) return;
  if (!t.ok(await alive(), 'That process is the running import', `Process ${pid} is not ~/bin/import.`)) return;
  await m.sh('sleep 4');
  const log = (await m.read('/home/dev/import.log')) ?? '';
  t.ok(/imported file \d+/.test(log), 'Its output is in import.log', 'import.log has no progress lines.');
  t.ok(log.includes('no index found'), 'Its errors are in import.log too', 'The message about the index is missing: it was written to stderr.');
  // The terminal closes, as when an SSH connection drops: the shell gets a SIGHUP and passes it on.
  await m.sh("pkill -HUP -u dev -f '^-bash'; sleep 5");
  const before = (await m.read('/home/dev/import.log')) ?? '';
  const lives = await alive();
  await m.sh('sleep 6');
  t.ok(lives && (await m.read('/home/dev/import.log')) !== before, 'It goes on after you log out', 'The import ended when the terminal closed: it got the hang-up signal. Something has to protect it from SIGHUP.');
}
