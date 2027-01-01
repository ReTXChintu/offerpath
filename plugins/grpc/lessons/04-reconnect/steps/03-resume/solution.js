// ==== file: server.js ====
export function createChat(wss) {
  const log = [];
  const handled = new Set();
  const ready = new Set();

  function accept({ id, text }) {
    if (handled.has(id)) return;
    handled.add(id);
    const message = { type: 'message', seq: log.length + 1, text };
    log.push(message);
    for (const ws of ready) ws.send(JSON.stringify(message));
  }

  wss.on('connection', (ws) => {
    ws.on('close', () => ready.delete(ws));
    ws.on('message', (raw) => {
      const message = JSON.parse(raw);
      if (message.type === 'hello') {
        for (const old of log.slice(message.after)) ws.send(JSON.stringify(old));
        ready.add(ws);
      }
      if (message.type === 'send') {
        accept(message);
        ws.send(JSON.stringify({ type: 'ack', id: message.id }));
      }
    });
  });
}

// ==== file: client.js ====
export function createClient(url, onMessage) {
  const outbox = new Map();
  let last = 0;
  let socket;

  const transmit = (message) => socket.send(JSON.stringify(message));

  function open() {
    socket = new WebSocket(url);
    socket.addEventListener('open', () => {
      transmit({ type: 'hello', after: last });
      for (const [id, text] of outbox) transmit({ type: 'send', id, text });
    });
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.type === 'ack') outbox.delete(message.id);
      if (message.type === 'message' && message.seq > last) {
        last = message.seq;
        onMessage(message.text);
      }
    });
    socket.addEventListener('close', () => setTimeout(open, 1000));
  }
  open();

  return {
    send(text) {
      const id = crypto.randomUUID();
      outbox.set(id, text);
      if (socket.readyState === WebSocket.OPEN) transmit({ type: 'send', id, text });
    },
  };
}
