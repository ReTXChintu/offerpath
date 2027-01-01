import crypto from 'node:crypto';

export function upgrade(req, socket) {
  const { 'sec-websocket-key': key, 'sec-websocket-version': version } = req.headers;
  if (version !== '13') return socket.end('HTTP/1.1 426 Upgrade Required\r\nsec-websocket-version: 13\r\ncontent-length: 0\r\n\r\n');
  if (!key) return socket.end('HTTP/1.1 400 Bad Request\r\ncontent-length: 0\r\n\r\n');
  const hash = crypto.createHash('sha1');
  hash.update(key);
  hash.update('258EAFA5-E914-47DA-95CA-C5AB0DC85B11');
  const head = `HTTP/1.1 101 Switching Protocols\r\nconnection: upgrade\r\nupgrade: websocket\r\nsec-websocket-accept: ${hash.digest().toString('base64')}\r\n\r\n`;
  socket.write(Buffer.concat([Buffer.from(head), Buffer.from([129, 7]), Buffer.from('welcome')]));
}
