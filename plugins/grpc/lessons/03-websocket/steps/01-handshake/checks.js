import { createServer } from 'node:http';
import net from 'node:net';

export default async function check(ctx, t) {
  const mod = await ctx.load(['upgrade']);
  if (!mod) return;
  const server = createServer();
  const ends = [];
  server.on('upgrade', (req, socket) => {
    ends.push(socket);
    socket.on('error', () => {});
    mod.upgrade(req, socket);
  });
  const port = await ctx.listen(server);

  /** Sends a handshake as text and returns the raw answer. */
  async function raw(headers) {
    const socket = net.connect(port, '127.0.0.1');
    const seen = { bytes: Buffer.alloc(0), ended: false };
    socket.on('data', (d) => (seen.bytes = Buffer.concat([seen.bytes, d])));
    socket.on('end', () => (seen.ended = true));
    socket.on('error', () => {});
    const list = ['GET /live HTTP/1.1', 'Host: shop.test', 'Upgrade: websocket', 'Connection: Upgrade', ...headers, '', ''];
    ctx.trace(`→ ${headers.join(', ')}`);
    socket.write(list.join('\r\n'));
    await ctx.advance(10);
    const text = seen.bytes.toString('latin1');
    const at = text.indexOf('\r\n\r\n');
    const [first = '', ...rest] = (at < 0 ? text : text.slice(0, at)).split('\r\n');
    ctx.trace(`← ${first || '(nothing)'}${rest.length ? `, ${rest.join(', ')}` : ''}`);
    return {
      complete: at >= 0,
      status: Number(/^HTTP\/1\.1 (\d{3})/.exec(first)?.[1] ?? 0),
      headers: Object.fromEntries(rest.map((l) => [l.slice(0, l.indexOf(':')).toLowerCase(), l.slice(l.indexOf(':') + 1).trim()])),
      body: at < 0 ? Buffer.alloc(0) : seen.bytes.subarray(at + 4),
      ended: seen.ended,
    };
  }

  // The key and the result are the example in the standard (RFC 6455).
  const good = await raw(['Sec-WebSocket-Version: 13', 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==']);
  t.ok(good.complete && good.status === 101 && /^websocket$/i.test(good.headers.upgrade ?? '') && /upgrade/i.test(good.headers.connection ?? ''), 'It answers 101 with Upgrade and Connection, and ends the headers with an empty line', `The answer was ${good.complete ? `status ${good.status} with ${ctx.show(good.headers)}` : 'not complete: the headers need an empty line at the end'}.`);
  t.equal(good.headers['sec-websocket-accept'], 's3pPLMBiTxaQ9kYGzzhZRbK+xOo=', 'Sec-WebSocket-Accept is the value from the standard’s own example', `For the key dGhlIHNhbXBsZSBub25jZQ== the standard says s3pPLMBiTxaQ9kYGzzhZRbK+xOo=, you sent ${good.headers['sec-websocket-accept']}.`);
  t.equal([...good.body], [0x81, 7, ...Buffer.from('welcome')], 'The first frame is 0x81, the length 7 and the text');

  const client = await ctx.ws(port);
  t.ok(client.status === 101 && client.open, 'A real WebSocket client accepts the connection', `The client refused it: ${client.error?.message ?? `status ${client.status}`}.`);
  await ctx.advance(10);
  t.equal(client.data(), ['welcome'], 'And it reads your frame as the message "welcome"');

  const old = await raw(['Sec-WebSocket-Version: 8', 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==']);
  t.equal([old.status, old.headers['sec-websocket-version'], old.ended], [426, '13', true], 'Version 8: 426 with the version you speak, and the connection ends', `Status ${old.status}, Sec-WebSocket-Version ${ctx.show(old.headers['sec-websocket-version'])}, the connection ${old.ended ? 'ended' : 'is still open'}.`);
  const none = await raw(['Sec-WebSocket-Version: 13']);
  t.equal([none.status, none.ended], [400, true], 'No key: 400, and the connection ends', `Status ${none.status}, the connection ${none.ended ? 'ended' : 'is still open'}.`);
}
