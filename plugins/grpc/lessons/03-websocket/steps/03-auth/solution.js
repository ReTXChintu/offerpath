import { randomBytes } from 'node:crypto';
import { WebSocketServer } from 'ws';

const TICKET_MS = 30_000;

function refuse(socket, status, text) {
  socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

export function createGate({ origins, onConnect }) {
  const wss = new WebSocketServer({ noServer: true });
  const tickets = new Map();
  const connections = new Map();

  function issue(userId) {
    const ticket = randomBytes(24).toString('base64url');
    tickets.set(ticket, { userId, expires: Date.now() + TICKET_MS });
    return ticket;
  }

  function redeem(ticket) {
    const found = tickets.get(ticket);
    tickets.delete(ticket);
    return found && Date.now() <= found.expires ? found.userId : null;
  }

  function upgrade(req, socket, head) {
    if (!origins.includes(req.headers.origin)) return refuse(socket, 403, 'Forbidden');
    const userId = redeem(new URL(req.url, 'http://localhost').searchParams.get('ticket'));
    if (userId === null) return refuse(socket, 401, 'Unauthorized');

    wss.handleUpgrade(req, socket, head, (ws) => {
      const mine = connections.get(userId) ?? new Set();
      connections.set(userId, mine.add(ws));
      ws.on('close', () => {
        mine.delete(ws);
        if (mine.size === 0 && connections.get(userId) === mine) connections.delete(userId);
      });
      onConnect(ws, userId);
    });
  }

  function signOut(userId) {
    for (const ws of connections.get(userId) ?? []) ws.close(4401, 'Signed out');
  }

  return { issue, upgrade, signOut };
}
