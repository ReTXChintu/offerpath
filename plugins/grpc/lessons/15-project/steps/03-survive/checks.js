import { createServer } from 'node:http';

import { WebSocketServer } from 'ws';

import { createEdge } from './edge.js';
import { createTracking } from './service.js';

export default async function check(ctx, t) {
  const mod = await ctx.load(['createSender', 'trackOrder']);
  if (!mod) return;

  // First the sender alone, on a socket that says how full it is.
  const sent = [];
  const callbacks = [];
  const ws = { bufferedAmount: 0, readyState: 1, send: (text, options, done) => (sent.push(JSON.parse(text)), callbacks.push(typeof options === 'function' ? options : done)) };
  const sender = mod.createSender(ws);
  const u = (orderId, version, status) => ({ type: 'update', orderId, version, status });
  const short = (list) => list.map((m) => (m.type === 'update' ? `${m.orderId} v${m.version} ${m.status}` : `${m.type} ${m.orderId}`));
  sender.send(u('a', 1, 'COOKING'));
  sender.send(u('a', 2, 'COOKING'));
  t.equal(short(sent.splice(0)), ['a v1 COOKING', 'a v2 COOKING'], 'Sender: with an empty buffer everything goes out at once');
  ws.bufferedAmount = 20_000;
  for (const m of [u('a', 3, 'COOKING'), u('b', 1, 'ON_THE_WAY'), u('a', 4, 'COOKING'), u('a', 5, 'ON_THE_WAY'), u('b', 2, 'ON_THE_WAY'), u('a', 6, 'ON_THE_WAY'), u('a', 7, 'DELIVERED'), { type: 'done', orderId: 'a' }]) sender.send(m);
  t.equal(sent.length, 0, 'Sender: with more than 16 KB in the buffer nothing is sent');
  ws.bufferedAmount = 0;
  callbacks.splice(0).forEach((done) => done?.());
  for (let i = 0; i < 20; i++) callbacks.splice(0).forEach((done) => done?.());
  const kept = short(sent);
  const of = (id) => kept.filter((k) => k.split(' ')[1] === id || k.startsWith(`${id} `));
  t.equal(of('a'), ['a v4 COOKING', 'a v6 ON_THE_WAY', 'a v7 DELIVERED', 'done a'], 'Sender: there is room again. The newest position of each status comes, every status change, and `done`', `Of order a it sent ${ctx.show(of('a'))}. When does it look again, and what may be replaced?`);
  t.equal(of('b'), ['b v2 ON_THE_WAY'], 'Sender: each order is looked at for itself');

  // The client alone, with a server that repeats itself.
  const echo = createServer();
  new WebSocketServer({ server: echo }).on('connection', (s) => {
    for (const v of [1, 2, 2, 1, 3]) s.send(JSON.stringify(u('o1', v, 'COOKING')));
    s.send(JSON.stringify({ type: 'done', orderId: 'o1' }));
  });
  const heard = [];
  mod.trackOrder(`ws://127.0.0.1:${await ctx.listen(echo)}`, 'o1', { onUpdate: (m) => heard.push(m.version), onDone: () => heard.push('done') });
  await ctx.advance(100);
  t.equal(heard, [1, 2, 3, 'done'], 'Client: an update it has seen already, or an older one, is ignored');

  // Now the whole chain: courier → service → edge with your sender → network → your client.
  const service = createTracking();
  const { port } = await ctx.rpc({ 'shop.v1.Tracking': service.handlers });
  const inside = await ctx.line(port);
  const { client: tracking } = await ctx.client('shop.v1.Tracking', inside.port, { trace: () => {} });
  const courier = await ctx.client('shop.v1.Tracking', port, { trace: () => {} });
  const edge = createEdge({ tracking, mayTrack: () => true });
  const http = createServer();
  const wss = new WebSocketServer({ server: http });
  let socket;
  wss.on('connection', (s) => {
    socket = s;
    s.on('error', () => {});
    edge.connect(s, 'ana');
  });
  const train = await ctx.line(await ctx.listen(http));
  let version = 0;
  const report = async (status) => {
    version += 1;
    ctx.until(courier.call('Report', { reportId: `r${version}`, orderId: 'o1', status, lat: 52 + version / 10_000, lng: 13 }));
    await ctx.advance(20);
  };
  const got = [];
  let done = 0;
  await report('COOKING');
  const from = ctx.clock.now();
  const at = () => Math.round((ctx.clock.now() - from) / 1000);
  mod.trackOrder(`ws://127.0.0.1:${train.port}`, 'o1', {
    onUpdate: (m) => {
      got.push(m);
      if (got.length < 25) ctx.trace(`the page shows version ${m.version}, ${m.status}`);
    },
    onDone: () => (done += 1),
    random: () => 1,
  });
  await ctx.advance(50);
  await report('ON_THE_WAY');
  const versions = () => got.map((m) => m.version);
  if (!t.equal(versions(), [1, 2], 'Chain: the page shows the first two updates')) return;

  ctx.trace('the train enters a tunnel');
  train.down();
  for (let i = 0; i < 3; i++) await report('ON_THE_WAY');
  const tries = train.tries.length;
  await ctx.advance(7100);
  const waits = train.tries.slice(tries).map((x, i, all) => (i ? Math.round(x - all[i - 1]) : null)).slice(1);
  t.ok(waits.length === 2 && Math.abs(waits[0] - 2000) < 50 && Math.abs(waits[1] - 4000) < 50, 'Chain: in the tunnel the client tries again with growing waits', `Between its tries were ${ctx.times(waits)}; 2000 and 4000 ms were expected.`);
  train.up();
  await ctx.advance(9000);
  t.equal(versions(), [1, 2, 3, 4, 5], 'Chain: out of the tunnel, everything that was missed comes, once and in order', `After ${at()} seconds the page has seen the versions ${versions().join(', ')}.`);

  ctx.trace('the tracking service is restarted, and the connection breaks at the same time');
  inside.down();
  train.cut();
  await report('ON_THE_WAY');
  await ctx.advance(1500);
  inside.up();
  await ctx.advance(20_000);
  await report('ON_THE_WAY');
  t.equal(versions().slice(5), [6, 7], 'Chain: both connections break at once, and nothing is lost or doubled', `The page has seen the versions ${versions().join(', ')}.`);

  ctx.trace('the phone is slow: it stops reading');
  train.slow(true);
  let most = 0;
  const before = got.length;
  for (let i = 0; i < 400; i++) {
    await report('ON_THE_WAY');
    most = Math.max(most, socket.bufferedAmount);
  }
  await report('DELIVERED');
  t.ok(most < 20_000, 'Chain: 400 updates for a phone that doesn’t read: the edge’s memory stays small', `${Math.round(most / 1024)} KB were waiting in the edge for one phone.`);
  ctx.trace('it reads again');
  train.slow(false);
  await ctx.advance(200);
  const late = got.slice(before);
  const rising = late.every((m, i) => i === 0 || m.version > late[i - 1].version);
  t.ok(rising && late.length < 400 && late.at(-1)?.status === 'DELIVERED' && late.at(-1).version === version && late.filter((m) => m.status === 'ON_THE_WAY').at(-1)?.version === version - 1, 'Chain: it reads again and jumps to the newest position, then DELIVERED', `The page got ${late.length} more updates, the last one was ${late.length ? short([{ ...late.at(-1) }]) : 'nothing'}; the order is at version ${version}.`);
  const made = train.tries.length;
  await ctx.advance(120_000);
  t.equal([done, train.tries.length - made, wss.clients.size, service.watching()], [1, 0, 0, 0], 'Chain: `done` comes once, the connection is closed, and nobody comes back', `onDone was called ${done} time(s), the client connected ${train.tries.length - made} more time(s), and ${wss.clients.size} connection(s) are open.`);
}
