// A local web server for the learner's handler, and a browser's view of it.
import { createServer, request } from 'node:http';

export async function serve(handler, describe) {
  const errors = [];
  const server = createServer(async (req, res) => {
    try {
      await handler(req, res);
    } catch (e) {
      errors.push(describe(e));
      if (!res.headersSent) res.writeHead(500);
      if (!res.destroyed) res.end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  server.unref();
  return { url: `http://127.0.0.1:${server.address().port}`, errors };
}

/**
 * Resolves when the headers are there: `{ status, headers, chunks: [{ at, text }], text(), ended, broken, close() }`.
 * `at` counts from the start of the request; `ended` is a promise.
 */
export function open(clock, url, { method = 'GET', headers = {}, body } = {}) {
  const start = clock.now();
  return new Promise((resolve, reject) => {
    const req = request(url, { method, agent: false, headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers } }, (res) => {
      const chunks = [];
      res.setEncoding('utf8');
      const view = {
        status: res.statusCode,
        headers: res.headers,
        headersAt: clock.now() - start,
        chunks,
        text: () => chunks.map((c) => c.text).join(''),
        /** The `data:` lines of server-sent events, parsed where they are JSON: `[{ event, data }]`. */
        events: () => eventsOf(view.text()),
        broken: false,
        done: false,
        close: () => req.destroy(),
      };
      view.ended = new Promise((end) => {
        res.on('data', (text) => chunks.push({ at: clock.now() - start, text }));
        res.on('end', () => (view.done = true));
        res.on('error', () => {});
        res.on('close', () => {
          view.broken = !res.complete;
          end(view);
        });
      });
      resolve(view);
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body));
  });
}

function eventsOf(text) {
  return text
    .split(/\r?\n\r?\n/)
    .filter((block) => /^data:/m.test(block))
    .map((block) => {
      const lines = block.split(/\r?\n/);
      const raw = lines
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).replace(/^ /, ''))
        .join('\n');
      let data = raw;
      try {
        data = JSON.parse(raw);
      } catch {
        /* plain text */
      }
      return { event: lines.find((l) => l.startsWith('event:'))?.slice(6).trim() ?? 'message', data };
    });
}
