// A WebSocket client for the checks (the real `ws`), which remembers what came and when.
import WebSocket from 'ws';

/**
 * Opens a connection: `{ messages: [{ at, data }], close: null | { code, reason, at }, status,
 * send(value), ready, closed, terminate() }`. Objects are sent as JSON, and JSON is
 * parsed when it arrives. `ready` resolves when it is open or refused.
 */
export function openSocket(clock, url, { protocols, headers, origin, trace = () => {}, name = 'client', autoPong = true } = {}) {
  const start = clock.now();
  const ws = new WebSocket(url.replace(/^http/, 'ws'), protocols, { headers, origin, autoPong, perMessageDeflate: false });
  const view = {
    ws,
    messages: [],
    pings: 0,
    close: null,
    status: null,
    /** Only the payloads, in order. */
    data: () => view.messages.map((m) => m.data),
    /** What came since the last time this was asked. */
    fresh() {
      const list = view.messages.slice(view.seen ?? 0).map((m) => m.data);
      view.seen = view.messages.length;
      return list;
    },
    send(value) {
      const text = typeof value === 'string' || value instanceof Uint8Array ? value : JSON.stringify(value);
      trace(`${name} → ${typeof text === 'string' ? text.slice(0, 100) : `(${text.length} bytes)`}`);
      if (ws.readyState === WebSocket.OPEN) ws.send(text, () => {});
    },
    end: (code = 1000, reason) => ws.close(code, reason),
    terminate: () => ws.terminate(),
    get open() {
      return ws.readyState === WebSocket.OPEN;
    },
  };
  ws.on('message', (raw, binary) => {
    let data = binary ? raw : raw.toString('utf8');
    if (!binary)
      try {
        data = JSON.parse(data);
      } catch {
        /* plain text */
      }
    view.messages.push({ at: clock.now() - start, data });
    trace(`${name} ← ${binary ? `(${raw.length} bytes)` : raw.toString('utf8').slice(0, 100)}`);
  });
  ws.on('ping', () => view.pings++);
  view.ready = new Promise((resolve) => {
    ws.on('open', () => {
      view.status = 101;
      resolve(view);
    });
    ws.on('unexpected-response', (req, res) => {
      view.status = res.statusCode;
      trace(`${name}: the upgrade was refused with ${res.statusCode}`);
      res.resume();
      req.destroy();
      resolve(view);
    });
    ws.on('error', (e) => {
      view.error = e;
      resolve(view);
    });
  });
  view.closed = new Promise((resolve) => {
    ws.on('close', (code, reason) => {
      view.close = { code, reason: reason.toString('utf8'), at: clock.now() - start };
      if (view.status === 101) trace(`${name}: closed with ${code}${view.close.reason ? ` "${view.close.reason}"` : ''}`);
      resolve(view);
    });
  });
  return view;
}
