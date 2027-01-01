// The HTTP side of the lab: a server on 127.0.0.1 that the official client
// talks to. It notes every request, and a check can step in between: somebody
// else writes just before a request, a request fails, bulk items are turned
// away. Behind it is the model (engine/cluster.mjs), or, for comparing, a real
// Elasticsearch (`reference`, its address: deps/reference/against-real.mjs).
import { createServer, request as httpRequest } from 'node:http';

const JSON_TYPE = 'application/vnd.elasticsearch+json;compatible-with=9';

/** `target` is a cluster with handle(), or the address of a real server. */
export async function openWire(target) {
  const requests = [];
  const rules = [];
  const sockets = new Set();

  const forward = ({ method, url, headers, text }) =>
    new Promise((resolve, reject) => {
      const { host: _h, connection: _c, 'x-lab': _x, 'content-length': _l, 'accept-encoding': _e, ...rest } = headers;
      const req = httpRequest(new URL(url, target), { method, headers: { ...rest, ...(text ? { 'content-length': Buffer.byteLength(text) } : {}) } }, async (res) => {
        let body = '';
        for await (const chunk of res.setEncoding('utf8')) body += chunk;
        let value = body;
        try {
          value = body && JSON.parse(body);
        } catch {
          /* plain text */
        }
        resolve({ status: res.statusCode, body: value });
      });
      req.on('error', reject);
      req.end(text);
    });
  const ask = (r) => (typeof target === 'string' ? forward(r) : target.handle({ method: r.method, path: r.path, query: r.query, text: r.text }));

  const server = createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req.setEncoding('utf8')) text += chunk;
    const url = new URL(req.url, 'http://lab');
    const r = { method: req.method, url: req.url, path: decodeURIComponent(url.pathname), query: Object.fromEntries(url.searchParams), headers: req.headers, text };
    const send = ({ status, body }) => {
      const out = req.method === 'HEAD' || body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body);
      res.writeHead(status, { 'content-type': JSON_TYPE, 'x-elastic-product': 'Elasticsearch', 'content-length': Buffer.byteLength(out) });
      res.end(out);
    };
    try {
      // The checks' own client: not noted, never disturbed.
      if (req.headers['x-lab'] === 'checks') return send(await ask(r));
      const lines = r.path.endsWith('/_bulk') ? text.split('\n').filter(Boolean) : null;
      const parse = (s) => {
        try {
          return s ? JSON.parse(s) : undefined;
        } catch {
          return s;
        }
      };
      const entry = { method: r.method, path: r.path, query: r.query, body: lines ? lines.map(parse) : parse(text), bytes: Buffer.byteLength(text), status: null, response: undefined };
      requests.push(entry);
      const active = rules.filter((x) => x.times > 0 && x.test(entry));
      for (const x of active) {
        x.times--;
        await x.before?.(entry);
      }
      const special = active.find((x) => x.instead);
      let answer;
      if (special) {
        answer = await special.instead(entry, (change = {}) => ask({ ...r, ...change }));
        if (answer === 'drop') return req.socket.destroy();
      } else answer = await ask(r);
      for (const x of active) await x.after?.(entry, answer);
      entry.status = answer.status;
      entry.response = answer.body;
      send(answer);
    } catch (e) {
      send({ status: 500, body: { error: { type: 'lab_error', reason: `The lab's model broke: ${e.message}` }, status: 500 } });
    }
  });
  server.on('connection', (s) => {
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();

  /** "PUT /jobs/_doc/" (the beginning), a RegExp on "METHOD /path", or a function of the request. */
  const matcher = (what) => (typeof what === 'function' ? what : what instanceof RegExp ? (r) => what.test(`${r.method} ${r.path}`) : (r) => `${r.method} ${r.path}`.startsWith(what));

  return {
    port,
    url: `http://127.0.0.1:${port}`,
    requests,
    /** The requests so far that match, or all. */
    sent: (what) => (what === undefined ? requests.slice() : requests.filter(matcher(what))),
    reset: () => void requests.splice(0),
    /** `{ before, after, instead }` around the next `times` requests that match. `instead` may answer "drop". */
    on(what, handlers, times = Infinity) {
      const rule = { test: matcher(what), times, ...handlers };
      rules.push(rule);
      return () => rules.splice(rules.indexOf(rule), 1);
    },
    /**
     * Turns bulk items away as a busy server does: `choose(item, n)` says the HTTP
     * status (429) or nothing. The other items are really done.
     */
    refuseItems(choose, times = Infinity) {
      return this.on(/\/_bulk$/, {
        async instead(entry, next) {
          const actions = [];
          for (let i = 0; i < entry.body.length; i++) {
            const [[op, meta]] = Object.entries(entry.body[i]);
            actions.push({ op, meta, lines: op === 'delete' ? [entry.body[i]] : [entry.body[i], entry.body[++i]] });
          }
          const fallback = entry.path.split('/').length > 2 ? entry.path.split('/')[1] : undefined;
          const refused = actions.map((a, n) => choose({ op: a.op, id: a.meta._id, doc: a.lines[1] }, n));
          const rest = actions.filter((_, n) => !refused[n]);
          const done = rest.length ? await next({ text: `${rest.flatMap((a) => a.lines).map((l) => JSON.stringify(l)).join('\n')}\n` }) : { status: 200, body: { took: 0, errors: false, items: [] } };
          if (done.status !== 200) return done;
          const items = [...done.body.items];
          const all = actions.map((a, n) =>
            refused[n]
              ? { [a.op]: { _index: a.meta._index ?? fallback, _id: a.meta._id, status: refused[n], error: { type: 'es_rejected_execution_exception', reason: 'rejected execution of coordinating operation [coordinating_and_primary_bytes=52428800, replica_bytes=0, all_bytes=52428800, coordinating_operation_bytes=1048576, max_coordinating_bytes=52428800]' } } }
              : items.shift());
          return { status: 200, body: { ...done.body, errors: done.body.errors || refused.some(Boolean), items: all } };
        },
      }, times);
    },
    close() {
      server.close();
      for (const s of sockets) s.destroy();
    },
  };
}
