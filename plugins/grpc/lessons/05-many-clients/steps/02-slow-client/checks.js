import { createServer } from 'node:http';

import { WebSocketServer } from 'ws';

const COURIERS = 200;

export default async function check(ctx, t) {
  const mod = await ctx.load(['createFeed']);
  if (!mod) return;
  const feed = mod.createFeed();
  const http = createServer();
  const wss = new WebSocketServer({ server: http });
  const ends = {};
  wss.on('connection', (ws, req) => {
    ws.on('error', () => {});
    ends[req.url.slice(1)] = ws;
    feed.add(ws);
  });
  const port = await ctx.listen(http);
  const train = await ctx.line(port);
  const quiet = { trace: () => {} };
  const fast = await ctx.ws(`ws://127.0.0.1:${port}/fast`, quiet);
  const slow = await ctx.ws(`ws://127.0.0.1:${train.port}/slow`, quiet);
  let second = 0;
  let most = 0;
  /** One second of the map: each courier moves once. */
  const tick = async () => {
    second += 1;
    for (let c = 0; c < COURIERS; c++) feed.publish({ courier: `c${c}`, lat: 51.5 + second / 1000, lng: -0.12 + c / 1000 });
    most = Math.max(most, ends.slow.bufferedAmount);
    await ctx.advance(1000);
  };
  const flat = (view) => view.data().flat();
  const lat = (s) => 51.5 + s / 1000;

  await tick();
  const first = flat(fast);
  t.ok(fast.data().every(Array.isArray) && first.length === COURIERS && first[7]?.courier === 'c7', 'A client that keeps up gets every position, in lists', `It got ${first.length} positions for ${COURIERS} that were published; the first message was ${ctx.show(fast.data()[0])}.`);
  t.equal(flat(slow).length, COURIERS, 'So does the phone, while its connection is good');
  const one = fast.messages.length;
  feed.publish({ courier: 'c0', lat: 0, lng: 0 });
  await ctx.advance(0);
  t.equal(fast.messages.length, one + 1, 'A position is sent at once, not with the next second');

  ctx.trace('the phone stops reading');
  train.slow(true);
  most = 0;
  for (let i = 0; i < 10; i++) await tick();
  t.ok(most <= 40_000, 'For ten seconds the phone reads nothing: only a little waits in the server’s memory', `${Math.round(most / 1024)} KB were waiting for this one client after 10 seconds, and it grows with every second. The limit is 16 KB.`);
  t.ok(flat(fast).length >= COURIERS * 11, 'The fast client gets everything in the meantime', `It got ${flat(fast).length} of ${COURIERS * 11 + 1} positions.`);

  slow.fresh();
  ctx.trace('the phone reads again');
  train.slow(false);
  await ctx.advance(500);
  const late = slow.fresh().flat();
  const last = new Map(late.map((p) => [p.courier, p.lat]));
  t.ok(last.size === COURIERS && [...last.values()].every((v) => v === lat(second)), 'The phone reads again: it ends with the newest position of every courier, without waiting for the next one', `It now has the newest position of ${[...last.values()].filter((v) => v === lat(second)).length} of ${COURIERS} couriers. Who sends the rest when there is room again?`);
  t.ok(late.length <= COURIERS * 3, 'It is not flooded with old positions', `It got ${late.length} positions; ${COURIERS} are new.`);
  await tick();
  const after = slow.fresh().flat();
  t.equal([after.length, after.every((p) => p.lat === lat(second))], [COURIERS, true], 'After that it keeps up like everybody else');

  ctx.trace('the phone stops reading again, for good');
  train.slow(true);
  for (let i = 0; i < 25; i++) await tick();
  t.ok(ends.slow.readyState === 1, '25 seconds without reading: it may still come back');
  for (let i = 0; i < 15; i++) await tick();
  t.ok(ends.slow.readyState === 3, 'More than 30 seconds above the limit: the connection is ended', ends.slow.readyState === 2 ? 'It is "closing": the close frame waits in the full buffer, and so does the connection.' : 'It is still open after 40 seconds.');
  t.ok(fast.open, 'The fast client is still connected');
}
