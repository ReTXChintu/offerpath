const LIMIT = 16_384;

export function createFeed() {
  const clients = new Map();

  function trySend(ws, state) {
    if (ws.bufferedAmount > LIMIT) {
      state.full ??= Date.now();
      if (Date.now() - state.full > 30_000) ws.terminate();
      return;
    }
    state.full = undefined;
    const list = Object.values(state.newest);
    state.newest = {};
    if (list.length) ws.send(JSON.stringify(list));
  }

  return {
    add(ws) {
      const state = { newest: {} };
      clients.set(ws, state);
      const timer = setInterval(() => trySend(ws, state), 200);
      ws.on('close', () => {
        clearInterval(timer);
        clients.delete(ws);
      });
    },
    publish(position) {
      for (const [ws, state] of clients) {
        state.newest[position.courier] = position;
        trySend(ws, state);
      }
    },
  };
}
