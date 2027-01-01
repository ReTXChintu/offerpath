// ==== file: client.js ====
export async function trackOrder(url, orderId, { onUpdate, onDone, random = Math.random }) {
  let have = 0;
  let limit = 1000;
  let finished = false;
  while (!finished) {
    const ws = new WebSocket(url);
    ws.onopen = () => ws.send(JSON.stringify({ type: 'track', orderId, after: have }));
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (finished) return;
      if (m.type === 'done') {
        finished = true;
        ws.close();
        onDone();
      } else if (m.type === 'update' && m.version > have) {
        have = m.version;
        limit = 1000;
        onUpdate(m);
      }
    };
    await new Promise((resolve) => (ws.onclose = resolve));
    if (finished) return;
    await new Promise((resolve) => setTimeout(resolve, random() * limit));
    limit = Math.min(30_000, limit * 2);
  }
}

// ==== file: sender.js ====
export function createSender(ws) {
  const perOrder = new Map();

  const ready = () => ws.bufferedAmount <= 16 * 1024;
  const out = (message) => ws.send(JSON.stringify(message), () => pump());

  function pump() {
    for (const [orderId, list] of perOrder) {
      while (list.length) {
        if (!ready()) return;
        out(list.shift());
      }
      perOrder.delete(orderId);
    }
  }

  return {
    send(message) {
      const list = perOrder.get(message.orderId);
      if (!list && ready()) return out(message);
      if (!list) return void perOrder.set(message.orderId, [message]);
      const last = list.at(-1);
      if (last && last.type === 'update' && message.type === 'update' && last.status === message.status) list.pop();
      list.push(message);
    },
  };
}
