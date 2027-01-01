import { WebSocketServer } from 'ws';

export function createSocketServer(server, handlers) {
  const wss = new WebSocketServer({ server });

  wss.on('connection', (ws) => {
    ws.on('message', async (raw) => {
      const { id, type, data } = JSON.parse(raw);
      const result = await handlers[type](data);
      ws.send(JSON.stringify({ id, result }));
    });
  });

  return wss;
}
