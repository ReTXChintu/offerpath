// ==== file: client.js ====
export function createClient(url, onMessage) {
  let pending = [];
  let seen = 0;
  let counter = 0;
  let ws = null;
  const me = Math.random().toString(36).slice(2);
  const json = (m) => ws.send(JSON.stringify(m));
  const start = () => {
    ws = new WebSocket(url);
    ws.onopen = () => {
      json({ type: 'hello', after: seen });
      pending.forEach(json);
    };
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.type === 'ack') pending = pending.filter((p) => p.id !== m.id);
      else if (m.seq > seen) {
        seen = m.seq;
        onMessage(m.text);
      }
    };
    ws.onclose = () => setTimeout(start, 500);
  };
  start();
  return {
    send(text) {
      const message = { type: 'send', id: `${me}-${++counter}`, text };
      pending.push(message);
      if (ws.readyState === 1) json(message);
    },
  };
}

// ==== file: server.js ====
export function createChat(wss) {
  const messages = new Map();
  const live = new Map();
  wss.on('connection', (ws) => {
    ws.on('close', () => live.delete(ws));
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.type === 'hello') {
        for (const old of messages.values()) if (old.seq > m.after) ws.send(JSON.stringify(old));
        live.set(ws, true);
        return;
      }
      if (!messages.has(m.id)) {
        const fresh = { type: 'message', seq: messages.size + 1, text: m.text };
        messages.set(m.id, fresh);
        live.forEach((_, other) => other.send(JSON.stringify(fresh)));
      }
      ws.send(JSON.stringify({ type: 'ack', id: m.id }));
    });
  });
}
