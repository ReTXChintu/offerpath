import { WebSocketServer } from 'ws';

const MAX_BYTES = 16 * 1024;

export function createSocketServer(server, handlers) {
  const wss = new WebSocketServer({ server, maxPayload: MAX_BYTES });

  wss.on('connection', (ws) => {
    const reply = (message) => ws.send(JSON.stringify(message));

    async function handle(text) {
      let message;
      try {
        message = JSON.parse(text);
      } catch {
        /* answered below */
      }
      if (typeof message !== 'object' || message === null || Array.isArray(message)) {
        return reply({ error: 'BAD_MESSAGE' });
      }
      const { id, type, data } = message;
      if (!Object.hasOwn(handlers, type)) return reply({ id, error: 'UNKNOWN_TYPE' });
      try {
        reply({ id, result: await handlers[type](data) });
      } catch (error) {
        console.error(type, error);
        reply({ id, error: 'FAILED' });
      }
    }

    ws.on('error', (error) => console.error('socket', error.message));
    ws.on('message', (raw, isBinary) => {
      if (isBinary) return ws.close(1003, 'Text only');
      handle(raw.toString());
    });
  });

  return wss;
}
