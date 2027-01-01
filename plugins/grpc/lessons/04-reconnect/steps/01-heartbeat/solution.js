export function heartbeat(wss, everyMs = 30_000) {
  const silent = new WeakSet();

  wss.on('connection', (ws) => {
    ws.on('pong', () => silent.delete(ws));
  });

  const timer = setInterval(() => {
    for (const ws of wss.clients) {
      if (silent.has(ws)) {
        ws.terminate();
        continue;
      }
      silent.add(ws);
      ws.ping();
    }
  }, everyMs);

  wss.on('close', () => clearInterval(timer));
}
