export const lab = { file: '/home/dev/report.sh' };

const OK = (r) => [[r, 97], [404, 3]];
const make = (m) => ({
  busy: m.logs.accessLog({ seed: 50, lines: 600, statuses: [[200, 84], [404, 6], [500, 6], [502, 4]] }),
  calm: m.logs.accessLog({ seed: 51, lines: 150, statuses: OK(200) }),
  few: m.logs.accessLog({ seed: 53, lines: 300, statuses: [[200, 98], [503, 2]] }),
  empty: { text: '', rows: [] },
});

function expected(rows) {
  const bad = rows.filter((r) => r.status >= 500);
  const lines = [`requests: ${rows.length}`, `errors: ${bad.length} (${(rows.length ? (100 * bad.length) / rows.length : 0).toFixed(1)}%)`];
  if (!rows.length) return { lines, top: [], code: 0 };
  const slow = rows.reduce((a, b) => (b.seconds > a.seconds ? b : a));
  lines.push(`slowest: ${slow.seconds.toFixed(3)} ${slow.path}`, 'top errors:');
  const counts = {};
  for (const r of bad) counts[r.path] = (counts[r.path] ?? 0) + 1;
  return { lines, counts, top: Object.values(counts).sort((a, b) => b - a).slice(0, 3), code: bad.length * 100 > rows.length * 5 ? 3 : 0 };
}

export async function setup(m) {
  const logs = make(m);
  await m.put('/home/dev/access.log', logs.busy.text);
  await m.put('/home/dev/logs/calm.log', logs.calm.text);
  await m.put('/home/dev/logs/a few errors.log', logs.few.text);
  await m.put('/home/dev/logs/empty.log', '');
}

export default async function check(m, t) {
  const logs = make(m);
  for (const [name, path, log] of [
    ['A bad day', '/home/dev/access.log', logs.busy],
    ['A day without errors', '/home/dev/logs/calm.log', logs.calm],
    ['A few errors, and a space in the name', "'/home/dev/logs/a few errors.log'", logs.few],
    ['An empty log', '/home/dev/logs/empty.log', logs.empty],
  ]) {
    const want = expected(log.rows);
    const r = await m.run(path);
    const got = r.out.replace(/\n$/, '').split('\n');
    const head = got.slice(0, want.lines.length);
    const at = want.lines.findIndex((l, i) => head[i] !== l);
    t.ok(at < 0, `${name}: the numbers are right`, `Line ${at + 1} should be ${JSON.stringify(want.lines[at])}, but it is ${JSON.stringify(head[at] ?? 'missing')}. ${r.err.trim().split('\n')[0]}`);
    const top = got.slice(want.lines.length).map((l) => l.trim().split(/\s+/));
    const right = top.length === want.top.length && top.every(([n, p], i) => Number(n) === want.top[i] && want.counts?.[p] === Number(n)) && new Set(top.map((x) => x[1])).size === top.length;
    t.ok(right, `${name}: the paths with the most errors`, `Expected ${want.top.length} lines with the counts ${want.top.join(', ') || '(none)'}, got: ${JSON.stringify(top.map((x) => x.join(' ')))}`);
    t.equal(r.code, want.code, `${name}: exit code ${want.code}`);
  }
  const none = await m.run('');
  t.ok(none.code === 2 && none.err.trim() && !none.out, 'Without a file name: a message on stderr and exit code 2', `exit code ${none.code}, stdout ${JSON.stringify(none.out.slice(0, 80))}, stderr ${JSON.stringify(none.err.slice(0, 120))}`);
  const gone = await m.run('/home/dev/nope.log');
  t.ok(gone.code === 1 && gone.err.trim() && !gone.out, 'A file that isn’t there: a message on stderr and exit code 1', `exit code ${gone.code}, stdout ${JSON.stringify(gone.out.slice(0, 80))}, stderr ${JSON.stringify(gone.err.slice(0, 120))}`);
}
