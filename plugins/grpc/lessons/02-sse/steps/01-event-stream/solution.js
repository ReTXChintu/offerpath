const KEEP_ALIVE_MS = 15_000;

export function createStream() {
  const open = new Set();

  function handler(req, res) {
    res.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
    });
    res.flushHeaders();
    const timer = setInterval(() => res.write(': still here\n\n'), KEEP_ALIVE_MS);
    open.add(res);
    res.on('close', () => {
      clearInterval(timer);
      open.delete(res);
    });
  }

  function send(event, text) {
    const data = text
      .split('\n')
      .map((line) => `data: ${line}\n`)
      .join('');
    for (const res of open) res.write(`event: ${event}\n${data}\n`);
  }

  return { handler, send, clients: () => open.size };
}
