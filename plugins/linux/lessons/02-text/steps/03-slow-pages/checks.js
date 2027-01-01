const log = (m) => m.logs.accessLog({ seed: 33, lines: 400 });

export async function setup(m) {
  await m.put('/home/dev/access.log', log(m).text);
}

export default async function check(m, t) {
  const groups = {};
  for (const r of log(m).rows) (groups[r.path] ??= []).push(r.seconds);
  const right = Object.entries(groups).map(([path, s]) => [s.reduce((a, b) => a + b, 0) / s.length, path]).sort((a, b) => b[0] - a[0]);
  const text = await m.read('/home/dev/slow.txt');
  if (!t.ok(text !== null, 'The file ~/slow.txt exists', 'There is no slow.txt in your home folder.')) return;
  const got = text.trim().split('\n').map((l) => l.trim().split(/\s+/));
  t.equal(got.map((g) => g[1]).sort(), right.map((r) => r[1]).sort(), 'It has one line for every path');
  const wrong = got.find(([avg, path]) => Math.abs(Number(avg) - (right.find((r) => r[1] === path)?.[0] ?? NaN)) > 0.0011 || !/^\d*\.\d{3}$/.test(avg));
  t.ok(!wrong, 'The averages are right, with three decimals',
    wrong && `${wrong[1] ?? 'A line'} has ${wrong[0]}, expected ${right.find((r) => r[1] === wrong[1])?.[0].toFixed(3) ?? 'another form'}. Divide the sum of the seconds by the number of requests of that path.`);
  t.equal(got[0]?.[1], right[0][1], 'The slowest path comes first');
  const times = got.map((g) => Number(g[0]));
  t.ok(times.every((v, i) => i === 0 || times[i - 1] >= v), 'The lines go from slow to fast', 'Sort the lines by number, biggest first.');
}
