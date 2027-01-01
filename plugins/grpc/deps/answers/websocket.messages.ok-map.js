import { WebSocketServer } from 'ws';

export function createSocketServer(server, handlers) {
  const known = new Map(Object.entries(handlers));
  const wss = new WebSocketServer({ server, maxPayload: 16_384 });
  wss.on('connection', (ws) => {
    const say = (message) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(message));
    ws.on('error', () => {});
    ws.on('message', (data, binary) => {
      if (binary) {
        ws.close(1003);
        return;
      }
      let message = null;
      try {
        message = JSON.parse(data.toString());
      } catch (e) {
        console.error(e);
      }
      if (!message || typeof message !== 'object' || Array.isArray(message)) return say({ error: 'BAD_MESSAGE' });
      const handler = known.get(message.type);
      if (!handler) return say({ id: message.id, error: 'UNKNOWN_TYPE' });
      Promise.resolve()
        .then(() => handler(message.data))
        .then(
          (result) => say({ id: message.id, result }),
          (error) => {
            console.error('failed', error);
            say({ id: message.id, error: 'FAILED' });
          },
        );
    });
  });
  return wss;
}
