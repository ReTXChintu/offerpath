import { createServer } from 'node:http';

import { WebSocketServer } from 'ws';

import { createTracking } from './service.js';

export default async function check(ctx, t) {
  const mod = await ctx.load(['createEdge']);
  if (!mod) return;
  const service = createTracking();
  const { port } = await ctx.rpc({ 'shop.v1.Tracking': service.handlers });
  // The edge reaches the service through a network that can break.
  const inside = await ctx.line(port);
  const { client: tracking } = await ctx.client('shop.v1.Tracking', inside.port, { trace: () => {} });
  const courier = await ctx.client('shop.v1.Tracking', port, { trace: () => {} });
  let n = 0;
  const report = async (orderId, status, lat = 52) => {
    await ctx.until(courier.call('Report', { reportId: `r${++n}`, orderId, status, lat, lng: 13 }));
    await ctx.advance(10);
  };
  const edge = mod.createEdge({ tracking, mayTrack: (user, orderId) => user === 'ana' || orderId === 'o9' });
  const http = createServer();
  const wss = new WebSocketServer({ server: http });
  wss.on('connection', (ws, req) => {
    ws.on('error', () => {});
    edge.connect(ws, req.url.slice(1));
  });
  const wsPort = await ctx.listen(http);
  const browser = (user, name = user) => ctx.ws(`ws://127.0.0.1:${wsPort}/${user}`, { name });
  const say = async (who, message) => {
    who.send(message);
    await ctx.advance(20);
    return who.fresh();
  };
  const short = (list) => list.map((m) => (m.type === 'update' ? `${m.orderId} v${m.version} ${m.status}` : `${m.type} ${m.orderId}${m.error ? ` ${m.error}` : ''}`));

  await report('o1', 'COOKING');
  await report('o1', 'ON_THE_WAY');
  await report('o2', 'COOKING');
  const ana = await browser('ana');
  const first = await say(ana, { type: 'track', orderId: 'o1', after: 0 });
  t.equal(first[0], { type: 'update', orderId: 'o1', version: 1, status: 'COOKING', lat: 52, lng: 13 }, 'An update of the stream goes to the browser with all its fields');
  t.equal(short(first), ['o1 v1 COOKING', 'o1 v2 ON_THE_WAY'], 'Ana tracks an order and gets what has happened so far');
  await say(ana, { type: 'track', orderId: 'o1', after: 0 });
  await say(ana, { type: 'track', orderId: 'o2', after: 1 });
  await report('o1', 'ON_THE_WAY', 53);
  await report('o2', 'ON_THE_WAY');
  t.equal(short(ana.fresh()), ['o1 v3 ON_THE_WAY', 'o2 v2 ON_THE_WAY'], 'Live updates of both orders come, once each, although she asked for o1 twice', `${service.watching()} streams are open for two orders.`);

  const ben = await browser('ben');
  t.equal(short(await say(ben, { type: 'track', orderId: 'o1', after: 0 })), ['error o1 FORBIDDEN'], 'Ben asks for Ana’s order: FORBIDDEN, and nothing else');
  t.equal(short(await say(ben, { type: 'track', orderId: 'o9', after: 0 })), ['error o9 NOT_FOUND'], 'An order that doesn’t exist: the name of the gRPC code');

  ctx.trace('the tracking service is restarted');
  inside.down();
  await report('o1', 'ON_THE_WAY', 54);
  await ctx.advance(3500);
  const quiet = short(ana.fresh());
  inside.up();
  ctx.trace('it is back');
  await ctx.advance(25_000);
  await report('o1', 'ON_THE_WAY', 55);
  t.ok(ana.open && !quiet.length, 'The service is down for 3 seconds: the browser hears nothing of it', `Ana got ${ctx.show(quiet)}${ana.open ? '' : ', and her connection was closed'}.`);
  t.equal(short(ana.fresh()), ['o1 v4 ON_THE_WAY', 'o1 v5 ON_THE_WAY'], 'It is back: what was missed comes, then the new one, and nothing twice');

  await say(ana, { type: 'untrack', orderId: 'o2' });
  t.equal(service.watching(), 1, '`untrack` cancels the stream at the service', `${service.watching()} streams are open; only o1 is still tracked.`);
  await report('o1', 'DELIVERED');
  t.equal(short(ana.fresh()), ['o1 v6 DELIVERED', 'done o1'], 'The order is delivered: the last update, and then `done`');
  const more = await say(ana, { type: 'track', orderId: 'o2', after: 0 });
  t.equal(short(more), ['o2 v1 COOKING', 'o2 v2 ON_THE_WAY'], 'After an untrack she can track the same order again');

  const phone = await browser('ana', 'ana’s phone');
  await say(phone, { type: 'track', orderId: 'o2', after: 0 });
  const before = service.watching();
  phone.terminate();
  await ctx.advance(50);
  t.equal([before, service.watching()], [2, 1], 'A browser disappears: its stream is cancelled', `${service.watching()} of ${before} streams are open. The service goes on sending to an edge that has nobody to give it to.`);

  inside.down();
  await ctx.advance(100);
  ana.terminate();
  await ctx.advance(100);
  inside.up();
  await ctx.advance(60_000);
  t.equal([service.watching(), ctx.clock.pending()], [0, 0], 'A browser leaves while the service is down: nothing is opened for it later', `${service.watching()} stream(s) were opened for a browser that is gone, and ${ctx.clock.pending()} timer(s) still run.`);
}
