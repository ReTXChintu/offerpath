import { randomBytes } from 'node:crypto';
import { WebSocketServer } from 'ws';

const TICKET_MS = 30_000;

function refuse(socket, status, text) {
  socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

export function createGate({ origins, onConnect }) {
  const wss = new WebSocketServer({ noServer: true });
  const tickets = new Map();

  function issue(userId) {
    const ticket = `ticket-${userId}`;
    tickets.set(ticket, userId);
    return ticket;
  }

  function upgrade(req, socket, head) {
    const userId = tickets.get(new URL(req.url, 'http://localhost').searchParams.get('ticket'));
    wss.handleUpgrade(req, socket, head, (ws) => onConnect(ws, userId));
  }

  function signOut(userId) {}

  return { issue, upgrade, signOut };
}
