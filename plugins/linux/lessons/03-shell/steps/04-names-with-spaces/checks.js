const NAMES = ['beach.JPG', 'my dog.JPG', 'two  spaces.JPG', '-first-.JPG', 'JPG notes.txt', 'done.jpg', 'map.JPG.txt', 'x.JPG.JPG'];

export async function setup(m) {
  for (const n of NAMES) await m.put(`/home/dev/photos/${n}`, `content of ${n}\n`);
}

export default async function check(m, t) {
  const have = {};
  for (const line of (await m.out(`cd /home/dev/photos && for f in * .[!.]*; do [ -f "./$f" ] && echo "$f|$(cat "./$f")"; done; true`)).split('\n')) {
    const [name, text] = line.split('|');
    if (name) have[name] = text;
  }
  const want = Object.fromEntries(NAMES.map((n) => [n.replace(/\.JPG$/, '.jpg'), `content of ${n}`]));
  const renamed = NAMES.filter((n) => n.endsWith('.JPG'));
  const still = renamed.filter((n) => n in have);
  t.equal(still, [], 'No name ends in .JPG any more', `Not renamed: ${still.map((n) => JSON.stringify(n)).join(', ')}.`);
  const missing = Object.keys(want).filter((n) => !(n in have));
  t.equal(missing, [], 'Every file has its right new name', `Missing: ${missing.map((n) => JSON.stringify(n)).join(', ')}. The folder has: ${Object.keys(have).map((n) => JSON.stringify(n)).join(', ')}.`);
  t.ok(Object.entries(want).every(([n, c]) => have[n] === undefined || have[n] === c), 'Each file has its own content');
  const extra = Object.keys(have).filter((n) => !(n in want) && !still.includes(n));
  t.equal(extra, [], 'There are no other files', `Unexpected: ${extra.map((n) => JSON.stringify(n)).join(', ')}.`);
}
