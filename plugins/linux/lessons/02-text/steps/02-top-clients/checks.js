const log = (m) => m.logs.accessLog({ seed: 7, lines: 500 });

export async function setup(m) {
  await m.put('/home/dev/access.log', log(m).text);
}

export default async function check(m, t) {
  const right = m.logs.tally(log(m).rows.map((r) => r.ip)).slice(0, 3);
  const text = await m.read('/home/dev/top.txt');
  if (!t.ok(text !== null, 'The file ~/top.txt exists', 'There is no top.txt in your home folder.')) return;
  const got = text.trim().split('\n').map((l) => l.trim().split(/\s+/));
  t.equal(got.length, 3, 'It has three lines');
  t.equal(got.map((g) => g[1]), right.map((r) => r[0]), 'The three busiest clients, in the right order',
    `Expected ${right.map((r) => r[0]).join(', ')}. Are equal addresses next to each other before you count them, and do you sort by number?`);
  t.equal(got.map((g) => g[0]), right.map((r) => String(r[1])), 'Each has its count in front');
}
