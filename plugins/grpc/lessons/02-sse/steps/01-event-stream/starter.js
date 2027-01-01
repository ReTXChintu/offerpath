const KEEP_ALIVE_MS = 15_000;

export function createStream() {
  const open = new Set();

  function handler(req, res) {
    res.writeHead(200, { 'content-type': 'text/plain' });
    open.add(res);
  }

  function send(event, text) {
    for (const res of open) res.write(`event: ${event}\ndata: ${text}\n`);
  }

  return { handler, send, clients: () => open.size };
}
