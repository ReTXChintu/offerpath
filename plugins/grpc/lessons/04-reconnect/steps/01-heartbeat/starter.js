export function heartbeat(wss, everyMs = 30_000) {
  // It pings, but nobody looks at the answers.
  setInterval(() => {
    for (const ws of wss.clients) ws.ping();
  }, everyMs);
}
