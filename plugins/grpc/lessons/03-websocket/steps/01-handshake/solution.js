import { createHash } from 'node:crypto';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

const answer = (socket, lines) => socket.write([...lines, '', ''].join('\r\n'));

function textFrame(text) {
  const bytes = Buffer.from(text);
  return Buffer.concat([Buffer.from([0x81, bytes.length]), bytes]);
}

export function upgrade(req, socket) {
  if (req.headers['sec-websocket-version'] !== '13') {
    answer(socket, ['HTTP/1.1 426 Upgrade Required', 'Sec-WebSocket-Version: 13', 'Connection: close']);
    return socket.end();
  }
  const key = req.headers['sec-websocket-key'];
  if (!key) {
    answer(socket, ['HTTP/1.1 400 Bad Request', 'Connection: close']);
    return socket.end();
  }

  const accept = createHash('sha1').update(key + GUID).digest('base64');
  answer(socket, [
    'HTTP/1.1 101 Switching Protocols',
    'Upgrade: websocket',
    'Connection: Upgrade',
    `Sec-WebSocket-Accept: ${accept}`,
  ]);
  socket.write(textFrame('welcome'));
}
