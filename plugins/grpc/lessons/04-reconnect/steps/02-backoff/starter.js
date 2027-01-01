export function connect(url, { onMessage, onStop, random = Math.random }) {
  let socket;

  function open() {
    socket = new WebSocket(url);
    socket.addEventListener('message', (event) => onMessage(event.data));
    // Every browser comes back after exactly one second, for ever.
    socket.addEventListener('close', () => setTimeout(open, 1000));
  }
  open();

  return {
    close() {
      socket.close();
    },
  };
}
