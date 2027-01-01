// ==== file: sender.js ====
const MAX_WAITING_BYTES = 16 * 1024;

export function createSender(ws) {
  return {
    send(message) {
      // Everything is sent, also to a phone that reads nothing.
      ws.send(JSON.stringify(message));
    },
  };
}

// ==== file: client.js ====
export function trackOrder(url, orderId, { onUpdate, onDone, random = Math.random }) {
  const socket = new WebSocket(url);
  socket.addEventListener('open', () => {
    socket.send(JSON.stringify({ type: 'track', orderId, after: 0 }));
  });
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.type === 'update') onUpdate(message);
    if (message.type === 'done') onDone();
  });
  // And when the train enters the tunnel?
}
