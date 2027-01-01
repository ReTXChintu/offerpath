export const lab = { file: '/home/dev/entrypoint.sh' };

const container = `#!/bin/bash
# A container in three lines: the script is PID 1 in a PID namespace of its own.
unshare --pid --fork --mount-proc --kill-child /home/dev/entrypoint.sh >/tmp/container.log 2>&1 &
unshare=$!
sleep 2
pid=$(pgrep -P $unshare)
ps -o pid,args --ppid $unshare --no-headers | sed 's/^/PID 1 of the container is (here) /'
curl -s -m 3 http://127.0.0.1:4000/health >/tmp/health.json
# docker stop: SIGTERM, ten seconds, SIGKILL.
start=$(date +%s%N)
kill -TERM "$pid"
for _ in $(seq 100); do kill -0 "$pid" 2>/dev/null || break; sleep 0.1; done
if kill -0 "$pid" 2>/dev/null; then echo 'still there after 10 s: SIGKILL'; kill -KILL "$pid"; fi
wait $unshare
echo "exit code $?"
echo "stopped after $(( ($(date +%s%N) - start) / 1000000 )) ms"
echo '--- log'
cat /tmp/container.log
`;

export async function setup(m) {
  await m.put('/usr/local/bin/container', container, { mode: '755', owner: 'root' });
}

export default async function check(m, t) {
  const r = await m.sh('/usr/local/bin/container');
  m.show(`$ docker run … && docker stop …\n${r.out}${r.err}`);
  t.ok((await m.read('/tmp/health.json'))?.includes('"ok"'), 'The app runs on port 4000', 'Nobody answered on port 4000 while the container was running.');
  t.ok(r.out.includes('SIGTERM received'), 'The app gets the SIGTERM', 'The app never logged that it is closing. PID 1 is the shell, and it doesn’t pass the signal on.');
  t.ok(!r.out.includes('SIGKILL'), 'The container stops without a SIGKILL', 'After ten seconds it was still there and had to be killed.');
}
