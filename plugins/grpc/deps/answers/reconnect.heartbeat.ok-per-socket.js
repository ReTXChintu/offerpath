export function heartbeat(wss, everyMs = 30_000) {
  wss.on('connection', (ws) => {
    let waiting = false;
    const timer = setInterval(() => {
      if (waiting) return ws.terminate();
      waiting = true;
      ws.ping();
    }, everyMs);
    ws.on('pong', () => (waiting = false));
    ws.on('close', () => clearInterval(timer));
  });
}
