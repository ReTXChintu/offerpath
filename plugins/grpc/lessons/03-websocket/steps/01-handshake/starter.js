import { createHash } from 'node:crypto';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

const answer = (socket, lines) => socket.write([...lines, '', ''].join('\r\n'));

export function upgrade(req, socket) {
  const key = req.headers['sec-websocket-key'];
  answer(socket, [
    'HTTP/1.1 101 Switching Protocols',
    'Upgrade: websocket',
    'Connection: Upgrade',
    `Sec-WebSocket-Accept: ${key}`,
  ]);
}
