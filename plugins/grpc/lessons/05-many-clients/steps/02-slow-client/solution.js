const MAX_WAITING_BYTES = 16 * 1024;
const MAX_STUCK_MS = 30_000;

export function createFeed() {
  const clients = new Set();

  function flush(client) {
    const { ws, newest } = client;
    if (ws.bufferedAmount > MAX_WAITING_BYTES) {
      client.stuckSince ??= Date.now();
      if (Date.now() - client.stuckSince >= MAX_STUCK_MS) ws.terminate();
      return;
    }
    client.stuckSince = null;
    if (newest.size === 0) return;
    const positions = [...newest.values()];
    newest.clear();
    ws.send(JSON.stringify(positions), (error) => {
      if (!error) flush(client);
    });
  }

  function add(ws) {
    const client = { ws, newest: new Map(), stuckSince: null };
    clients.add(client);
    ws.on('close', () => clients.delete(client));
  }

  function publish(position) {
    for (const client of clients) {
      client.newest.set(position.courier, position);
      flush(client);
    }
  }

  return { add, publish };
}
