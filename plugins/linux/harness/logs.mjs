// Made-up log files for the lessons: the same every time (a seed, no clock),
// with the truth beside the text so that a check never has to parse it back.

/** Small, repeatable random numbers (mulberry32). */
export function random(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (from, to) => from + Math.floor(next() * (to - from + 1)),
    pick: (list) => list[Math.floor(next() * list.length)],
    /** [value, weight] pairs. */
    weighted(pairs) {
      let n = next() * pairs.reduce((s, [, w]) => s + w, 0);
      for (const [v, w] of pairs) if ((n -= w) < 0) return v;
      return pairs.at(-1)[0];
    },
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (n) => String(n).padStart(2, '0');
/** nginx's own time format. */
export const nginxTime = (d) =>
  `${two(d.getUTCDate())}/${MONTHS[d.getUTCMonth()]}/${d.getUTCFullYear()}:${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} +0000`;

const ROUTES = [
  ['GET /', 20],
  ['GET /orders', 24],
  ['GET /products?page=2', 12],
  ['GET /assets/app.js', 16],
  ['POST /orders', 8],
  ['GET /cart', 10],
  ['POST /login', 5],
  ['GET /health', 5],
];
const CLIENTS = [
  ['203.0.113.7', 30],
  ['198.51.100.23', 18],
  ['203.0.113.99', 11],
  ['192.0.2.44', 9],
  ['198.51.100.8', 6],
  ['192.0.2.101', 4],
  ['203.0.113.58', 3],
  ['198.51.100.77', 2],
];
const AGENTS = ['Mozilla/5.0 (X11; Linux x86_64)', 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1)', 'curl/8.9.1', 'kube-probe/1.37'];

/**
 * An nginx access log in the "combined" format, with the request time as the
 * last field (the usual extension). Returns { text, rows }: rows have ip, time,
 * method, path, status, bytes, seconds.
 */
export function accessLog({ seed = 1, lines = 400, from = '2026-11-05T00:00:00Z', stepMs = 90_000, routes = ROUTES, clients = CLIENTS, statuses } = {}) {
  const r = random(seed);
  const rows = [];
  let at = Date.parse(from);
  for (let i = 0; i < lines; i++) {
    at += r.int(1, stepMs);
    const [method, path] = r.weighted(routes).split(' ');
    const status = r.weighted(statuses ?? (path === '/orders' ? [[method === 'POST' ? 201 : 200, 88], [500, 5], [502, 4], [404, 3]] : [[200, 90], [304, 5], [404, 4], [500, 1]]));
    const seconds = (status >= 500 ? r.int(900, 3000) : path === '/orders' ? r.int(80, 900) : r.int(1, 120)) / 1000;
    rows.push({ ip: r.weighted(clients), time: new Date(at), method, path, status, bytes: status === 304 ? 0 : r.int(120, 24000), seconds, agent: r.pick(AGENTS) });
  }
  const text = rows
    .map((w) => `${w.ip} - - [${nginxTime(w.time)}] "${w.method} ${w.path} HTTP/1.1" ${w.status} ${w.bytes} "-" "${w.agent}" ${w.seconds.toFixed(3)}\n`)
    .join('');
  return { text, rows };
}

/** How often each value occurs, most often first, then by name: [[value, count], …]. */
export function tally(values) {
  const n = new Map();
  for (const v of values) n.set(v, (n.get(v) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
}

/** An application log: `2026-11-05T03:12:09Z error payment timed out order=1042`. Returns { text, rows }. */
export function appLog({ seed = 2, lines = 300, from = '2026-11-05T00:00:00Z', stepMs = 120_000, messages } = {}) {
  const r = random(seed);
  const kinds = messages ?? [
    [['info', () => `GET /orders 200`], 60],
    [['info', () => `POST /orders 201 order=${r.int(1000, 1999)}`], 20],
    [['warn', () => `slow query ms=${r.int(500, 2400)}`], 9],
    [['error', () => `payment timed out order=${r.int(1000, 1999)}`], 6],
    [['error', () => `database connection refused host=db-1`], 3],
  ];
  const rows = [];
  let at = Date.parse(from);
  for (let i = 0; i < lines; i++) {
    at += r.int(1, stepMs);
    const [level, make] = r.weighted(kinds);
    rows.push({ time: new Date(at).toISOString().replace('.000', '').replace(/\.\d+Z$/, 'Z'), level, text: make() });
  }
  return { rows, text: rows.map((w) => `${w.time} ${w.level} ${w.text}\n`).join('') };
}
