const log = (m) => m.logs.accessLog({ seed: 14, lines: 300 });

export async function setup(m) {
  await m.put('/home/dev/access.log', log(m).text);
}

export default async function check(m, t) {
  const sums = {};
  for (const r of log(m).rows) sums[r.ip] = (sums[r.ip] ?? 0) + r.bytes;
  const right = Object.entries(sums).sort((a, b) => b[1] - a[1]);
  const text = await m.read('/home/dev/traffic.txt');
  if (!t.ok(text !== null, 'The file ~/traffic.txt exists', 'There is no traffic.txt in your home folder.')) return;
  const got = text.trim().split('\n').map((l) => l.trim().split(/\s+/));
  t.equal(got.map((g) => g[1]).sort(), right.map((r) => r[0]).sort(), 'It has one line for every client');
  const wrong = got.find(([n, ip]) => Number(n) !== sums[ip]);
  t.ok(!wrong, 'The sums are right', wrong && `${wrong[1]} has ${wrong[0]}, expected ${sums[wrong[1]]}.`);
  t.equal(got.map((g) => g[1]), right.map((r) => r[0]), 'The client with the most bytes comes first, then the others in order');
}
