const FIRST_MS = 1000;
const MAX_MS = 30_000;
const STABLE_MS = 10_000;
const FINAL = [1008, 4401];

export function connect(url, { onMessage, onStop, random = Math.random }) {
  let socket;
  let timer;
  let closed = false;
  let failures = 0;

  function open() {
    let openedAt = null;
    socket = new WebSocket(url);
    socket.addEventListener('open', () => (openedAt = Date.now()));
    socket.addEventListener('message', (event) => onMessage(event.data));
    socket.addEventListener('close', (event) => {
      if (closed) return;
      if (FINAL.includes(event.code)) return onStop?.(event.code);
      if (openedAt !== null && Date.now() - openedAt >= STABLE_MS) failures = 0;
      const limit = Math.min(MAX_MS, FIRST_MS * 2 ** failures);
      failures += 1;
      timer = setTimeout(open, random() * limit);
    });
  }
  open();

  return {
    close() {
      closed = true;
      clearTimeout(timer);
      socket.close();
    },
  };
}
