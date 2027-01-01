// Plain HTTP: a local server for the learner's handler, a request with every
// chunk and its time, and a small EventSource (Node 22 has one only behind a flag).
import { createServer, request } from 'node:http';

/** `handler(req, res)` on a free port of 127.0.0.1: `{ url, port, errors, server }`. */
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
  await listen(server);
  return { url: `http://127.0.0.1:${server.address().port}`, port: server.address().port, errors, server };
}

export async function listen(server) {
  if (!server.listening) await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  server.unref();
  return server.address().port;
}

/**
 * Sends a request and returns at once: `{ status, headers, chunks: [{ at, text }], text(), json(),
 * bytes(), answered, ended, endedAt, broken, error, close() }`. `status` is null until the headers
 * are there (`answered`), `endedAt` until the whole answer is (`ended`). Times are virtual ms since
 * the request; `close()` is the browser going away.
 */
export function ask(clock, url, { method = 'GET', headers = {}, body, trace = () => {} } = {}) {
  const start = clock.now();
  const parts = [];
  const path = new URL(url).pathname + new URL(url).search;
  const view = {
    status: null,
    headers: {},
    chunks: [],
    endedAt: null,
    broken: false,
    bytes: () => Buffer.concat(parts),
    text: () => view.bytes().toString('utf8'),
    json: () => {
      try {
        return JSON.parse(view.text());
      } catch {
        return view.text();
      }
    },
  };
  trace(`${method} ${path}`);
  let answered;
  let ended;
  view.answered = new Promise((resolve) => (answered = resolve));
  view.ended = new Promise((resolve) => (ended = resolve));
  const req = request(url, { method, agent: false, headers }, (res) => {
    view.status = res.statusCode;
    view.headers = res.headers;
    res.on('data', (d) => {
      parts.push(d);
      view.chunks.push({ at: clock.now() - start, text: d.toString('utf8') });
    });
    res.on('error', () => {});
    res.on('close', () => {
      view.broken = !res.complete;
      view.endedAt = clock.now() - start;
      trace(`${method} ${path} ← ${view.status}${view.broken ? ' (broken off)' : ''} ${view.text().slice(0, 100)}`);
      ended(view);
    });
    answered(view);
  });
  req.on('error', (error) => {
    view.error = error;
    answered(view);
    ended(view);
  });
  req.end(body === undefined ? undefined : typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body));
  view.close = () => req.destroy();
  return view;
}

/**
 * A browser's EventSource, cut down: it parses the stream by the standard's
 * rules, reconnects by itself after `retry` (3 seconds until the server says
 * otherwise) with `Last-Event-ID`, and gives up when the answer is not a 200
 * with the type text/event-stream. `events` is what it received.
 */
export class EventSource {
  constructor(clock, url, trace = () => {}) {
    Object.assign(this, { clock, url, trace, start: clock.now() });
    this.events = [];
    /** One entry per request: `{ at, lastEventId, status }`. */
    this.requests = [];
    this.comments = 0;
    this.retry = 3000;
    this.lastEventId = '';
    this.closed = false;
    this.#connect();
  }
  #connect() {
    if (this.closed) return;
    const entry = { at: this.clock.now() - this.start, lastEventId: this.lastEventId };
    this.requests.push(entry);
    let over = false;
    const again = () => {
      if (over || this.closed) return;
      over = true;
      this.timer = this.clock.setTimeout(() => this.#connect(), this.retry);
    };
    this.req = request(
      this.url,
      { agent: false, headers: { accept: 'text/event-stream', ...(this.lastEventId ? { 'last-event-id': encodeURI(this.lastEventId) } : {}) } },
      (res) => {
        entry.status = res.statusCode;
        entry.type = res.headers['content-type'];
        if (res.statusCode !== 200 || !/^text\/event-stream\b/.test(entry.type ?? '')) {
          this.closed = true;
          this.failed = `status ${res.statusCode}, content type ${entry.type ?? '(none)'}`;
          res.resume();
          return;
        }
        res.setEncoding('utf8');
        let rest = '';
        let event = { data: [], type: '' };
        const field = (line) => {
          if (line === '') {
            if (event.data.length) {
              const data = event.data.join('\n');
              const e = { type: event.type || 'message', data, id: this.lastEventId, at: this.clock.now() - this.start };
              this.events.push(e);
              this.trace(`← event ${e.type}${e.id ? ` id ${e.id}` : ''}: ${data}`);
            }
            event = { data: [], type: '' };
            return;
          }
          if (line.startsWith(':')) return void this.comments++;
          const at = line.indexOf(':');
          const name = at < 0 ? line : line.slice(0, at);
          const value = at < 0 ? '' : line.slice(at + 1).replace(/^ /, '');
          if (name === 'data') event.data.push(value);
          else if (name === 'event') event.type = value;
          else if (name === 'id' && !value.includes('\0')) this.lastEventId = value;
          else if (name === 'retry' && /^\d+$/.test(value)) this.retry = Number(value);
        };
        res.on('data', (text) => {
          rest += text;
          const lines = rest.split(/\r\n|\n|\r/);
          rest = lines.pop();
          lines.forEach(field);
        });
        res.on('error', () => {});
        res.on('close', again);
      },
    );
    this.req.on('error', again);
    this.req.end();
  }
  /** The events' data, parsed as JSON where it is. */
  data() {
    return this.events.map((e) => {
      try {
        return JSON.parse(e.data);
      } catch {
        return e.data;
      }
    });
  }
  close() {
    this.closed = true;
    this.clock.clearTimeout(this.timer);
    this.req.destroy();
  }
}
