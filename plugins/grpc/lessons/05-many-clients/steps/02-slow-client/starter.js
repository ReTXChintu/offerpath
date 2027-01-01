const MAX_WAITING_BYTES = 16 * 1024;
const MAX_STUCK_MS = 30_000;

export function createFeed() {
  const clients = new Set();

  function add(ws) {
    clients.add(ws);
    ws.on('close', () => clients.delete(ws));
  }

  function publish(position) {
    // send() takes everything, also for a client that reads nothing.
    for (const ws of clients) ws.send(JSON.stringify([position]));
  }

  return { add, publish };
}
