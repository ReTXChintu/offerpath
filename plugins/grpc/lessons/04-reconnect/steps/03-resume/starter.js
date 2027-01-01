// ==== file: server.js ====
export function createChat(wss) {
  const log = [];

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      const message = JSON.parse(raw);
      if (message.type === 'send') {
        const entry = { type: 'message', seq: log.length + 1, text: message.text };
        log.push(entry);
        for (const client of wss.clients) client.send(JSON.stringify(entry));
      }
    });
  });
}

// ==== file: client.js ====
export function createClient(url, onMessage) {
  let socket;

  const transmit = (message) => socket.send(JSON.stringify(message));

  function open() {
    socket = new WebSocket(url);
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.type === 'message') onMessage(message.text);
    });
    // It comes back, but it doesn't say what it has missed.
    socket.addEventListener('close', () => setTimeout(open, 1000));
  }
  open();

  return {
    send(text) {
      if (socket.readyState === WebSocket.OPEN) transmit({ type: 'send', text });
    },
  };
}
