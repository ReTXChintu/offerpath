import { randomUUID } from 'node:crypto';
import { WebSocketServer } from 'ws';

export function createGate({ origins, onConnect }) {
  const wss = new WebSocketServer({ noServer: true });
  const tickets = new Map();
  const refuse = (socket, line) => {
    socket.write(`HTTP/1.1 ${line}\r\nConnection: close\r\n\r\n`);
    socket.end();
  };
  return {
    issue(userId) {
      const ticket = randomUUID();
      const timer = setTimeout(() => tickets.delete(ticket), 30_000);
      tickets.set(ticket, { userId, timer });
      return ticket;
    },
    upgrade(req, socket, head) {
      if (!new Set(origins).has(req.headers.origin)) return refuse(socket, '403 Forbidden');
      const ticket = new URLSearchParams(req.url.split('?')[1]).get('ticket');
      const entry = tickets.get(ticket);
      if (!entry) return refuse(socket, '401 Unauthorized');
      clearTimeout(entry.timer);
      tickets.delete(ticket);
      wss.handleUpgrade(req, socket, head, (ws) => {
        ws.userId = entry.userId;
        onConnect(ws, entry.userId);
      });
    },
    signOut(userId) {
      for (const ws of wss.clients) if (ws.userId === userId) ws.close(4401);
    },
  };
}
