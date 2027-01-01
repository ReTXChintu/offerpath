import { createServer } from 'node:http';

import { WebSocketServer } from 'ws';

export default async function check(ctx, t) {
  const mod = await ctx.load(['heartbeat']);
  if (!mod) return;
  const http = createServer();
  const wss = new WebSocketServer({ server: http });
  wss.on('connection', (ws) => ws.on('error', () => {}));
  mod.heartbeat(wss);
  const port = await ctx.listen(http);
  const tunnel = await ctx.line(port);

  const quiet = await ctx.ws(port, { name: 'quiet' });
  const mute = await ctx.ws(port, { name: 'mute', autoPong: false });
  const phone = await ctx.ws(tunnel.port, { name: 'phone' });
  const { clients } = wss;
  await ctx.advance(29_000);
  t.equal([quiet.pings, clients.size], [0, 3], 'Nothing happens in the first 29 seconds');
  await ctx.advance(2000);
  t.equal([quiet.pings, phone.pings], [1, 1], 'After 30 seconds everybody gets a ping');
  await ctx.advance(30_000);
  t.ok(mute.close !== null, 'A client that doesn’t answer the ping is ended before the next one', 'It got a ping 30 seconds ago and never answered. It still counts as connected.');
  t.ok(quiet.open && phone.open, 'The two that answer stay connected', `quiet: ${quiet.open ? 'open' : 'ended'}, phone: ${phone.open ? 'open' : 'ended'}.`);

  tunnel.freeze();
  ctx.trace('the phone drives into a tunnel: its connection is silent, and nobody is told');
  const died = ctx.clock.now();
  let noticed = null;
  while (ctx.clock.now() - died < 200_000 && noticed === null) {
    await ctx.advance(1000);
    if (clients.size === 1) noticed = ctx.clock.now() - died;
  }
  t.ok(noticed !== null && noticed <= 61_000, 'The phone in the tunnel is gone after at most 60 seconds', noticed === null ? 'After more than three minutes the server still believes in this connection.' : `It took ${noticed / 1000} seconds. \`close()\` waits for an answer first; a dead connection never gives one.`);
  await ctx.advance(600_000);
  t.ok(quiet.open && quiet.messages.length === 0, 'A client that says nothing for ten minutes, but answers pings, stays', 'Being quiet is normal. Only a ping without an answer means that somebody is gone.');

  quiet.terminate();
  wss.close();
  http.close();
  await ctx.advance(10);
  t.equal(ctx.clock.pending(), 0, 'The server closes: the timer stops', 'A timer that runs on keeps the process alive, and your deploy waits for it.');
}
