const log = (m) =>
  m.logs.accessLog({
    seed: 91,
    lines: 500,
    routes: [['GET /', 20], ['GET /orders', 20], ['GET /summer-sale', 15], ['GET /old/help.html', 9], ['GET /img/404.png', 14], ['GET /jobs', 5]],
    statuses: [[200, 70], [404, 30]],
  });

export async function setup(m) {
  await m.put('/home/dev/access.log', log(m).text);
}

export default async function check(m, t) {
  const all = Object.fromEntries(m.logs.tally(log(m).rows.filter((r) => r.status === 404).map((r) => r.path)));
  const best = Object.values(all).sort((a, b) => b - a).slice(0, 3);
  const text = await m.read('/home/dev/missing.txt');
  if (!t.ok(text !== null, 'The file ~/missing.txt exists', 'There is no missing.txt in your home folder.')) return;
  const got = text.trim().split('\n').map((l) => l.trim().split(/\s+/));
  t.equal(got.length, 3, 'It has three lines');
  t.ok(got.every(([n, p]) => all[p] === Number(n)), 'Each path has its number of 404s in front',
    `Expected, for example, ${best[0]} ${Object.keys(all).find((p) => all[p] === best[0])}. Count only lines whose status, field 9, is 404: the number can also be in a path or a size.`);
  t.equal(got.map((g) => Number(g[0])), best, 'They are the three with the most, in order');
}
