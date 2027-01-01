const RIGHT = { 'db-1 5432': 'open', 'db-1 6379': 'timeout', 'db-1 27017': 'refused', 'cache-1 6379': 'unknown-host' };
const WHY = {
  'db-1 5432': 'the connection succeeds at once',
  'db-1 6379': 'nothing comes back until your limit is over',
  'db-1 27017': 'the answer comes at once, and it is no',
  'cache-1 6379': 'it fails before any connection: there is no address',
};

export default async function check(m, t) {
  const text = await m.read('/home/dev/report.txt');
  if (!t.ok(text !== null, 'The file ~/report.txt exists')) return;
  const got = {};
  for (const l of text.trim().split('\n')) {
    const [host, port, word] = l.trim().toLowerCase().split(/[\s:]+/);
    got[`${host} ${port}`] = word;
  }
  for (const [target, word] of Object.entries(RIGHT))
    t.ok(got[target] === word, `${target} is right`, got[target] ? `You wrote "${got[target]}". Try it again: ${WHY[target]}.` : 'There is no line for it, in the form: host, port, word.');
}
