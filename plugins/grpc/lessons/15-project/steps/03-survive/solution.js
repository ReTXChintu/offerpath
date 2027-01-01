// ==== file: sender.js ====
const MAX_WAITING_BYTES = 16 * 1024;

export function createSender(ws) {
  let waiting = [];

  const isFull = () => ws.bufferedAmount > MAX_WAITING_BYTES;
  const transmit = (message) => ws.send(JSON.stringify(message), (error) => error || flush());

  function flush() {
    while (waiting.length > 0 && !isFull()) transmit(waiting.shift());
  }

  function keep(message) {
    const at = waiting.findLastIndex((m) => m.orderId === message.orderId);
    const last = waiting[at];
    const replaces = last?.type === 'update' && message.type === 'update' && last.status === message.status;
    if (replaces) waiting[at] = message;
    else waiting.push(message);
  }

  return {
    send(message) {
      if (waiting.length === 0 && !isFull()) transmit(message);
      else keep(message);
    },
  };
}

// ==== file: client.js ====
const FIRST_MS = 1000;
const MAX_MS = 30_000;

export function trackOrder(url, orderId, { onUpdate, onDone, random = Math.random }) {
  let version = 0;
  let failures = 0;
  let isDone = false;

  function open() {
    const socket = new WebSocket(url);
    socket.addEventListener('open', () => {
      socket.send(JSON.stringify({ type: 'track', orderId, after: version }));
    });
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.type === 'update' && message.version > version) {
        version = message.version;
        failures = 0;
        onUpdate(message);
      }
      if (message.type === 'done') {
        isDone = true;
        onDone();
        socket.close();
      }
    });
    socket.addEventListener('close', () => {
      if (isDone) return;
      const limit = Math.min(MAX_MS, FIRST_MS * 2 ** failures);
      failures += 1;
      setTimeout(open, random() * limit);
    });
  }
  open();
}
