import { createServer } from 'node:http';

import { WebSocketServer } from 'ws';

export default async function check(ctx, t) {
  const mod = await ctx.load(['createNode']);
  if (!mod) return;
  const bus = ctx.bus({ delayMs: 5 });
  /** One server with its own connection to the bus. */
  const start = async () => {
    const node = mod.createNode(bus.connect());
    const http = createServer();
    const wss = new WebSocketServer({ server: http });
    wss.on('connection', (ws) => {
      ws.on('error', () => {});
      node.connect(ws);
    });
    return ctx.listen(http);
  };
  const [A, B] = [await start(), await start()];
  const ana = await ctx.ws(A, { name: 'ana (A)' });
  const amy = await ctx.ws(A, { name: 'amy (A)' });
  const ben = await ctx.ws(B, { name: 'ben (B)' });
  const join = async (who, room) => {
    who.send({ type: 'join', room });
    await ctx.advance(50);
    return who.fresh();
  };

  t.equal(await join(ana, 'pizza'), [{ type: 'joined', room: 'pizza' }], 'Ana joins on server A');
  await join(amy, 'pizza');
  await join(ben, 'pizza');
  ana.send({ type: 'say', room: 'pizza', text: 'Who is hungry?' });
  await ctx.advance(50);
  const said = { type: 'said', room: 'pizza', text: 'Who is hungry?' };
  t.equal(ben.fresh(), [said], 'Ben, on server B, reads what Ana wrote on server A', 'Server B knows nothing about the connections of server A. Something has to carry the message over.');
  t.equal([ana.fresh(), amy.fresh()], [[said], [said]], 'On her own server everybody reads it exactly once, Ana too', 'If you send it directly and also publish it, your own people get it twice.');
  const channel = bus.stats.published.at(-1)?.channel;
  t.equal(channel, 'room:pizza', 'The channel of the room is `room:pizza`');
  const before = bus.stats.delivered;
  ben.send({ type: 'say', room: 'pizza', text: 'Me' });
  await ctx.advance(50);
  t.equal(bus.stats.delivered - before, 2, 'Each server has one subscription for the room, however many people are in it', `One message was handed out ${bus.stats.delivered - before} times by the channel; there are 2 servers.`);

  [ana, amy, ben].forEach((p) => p.fresh());
  ana.send({ type: 'say', room: 'pizza', text: '1' });
  ben.send({ type: 'say', room: 'pizza', text: '2' });
  ana.send({ type: 'say', room: 'pizza', text: '3' });
  await ctx.advance(50);
  const orders = [ana, amy, ben].map((p) => p.fresh().map((m) => m.text).join());
  t.ok(orders[0].split(',').length === 3 && orders.every((o) => o === orders[0]), 'Both servers show the messages in the same order', `Ana, Amy and Ben read ${ctx.show(orders)}.`);

  const bea = await ctx.ws(B, { name: 'bea (B)' });
  const bob = await ctx.ws(B, { name: 'bob (B)' });
  await ctx.advance(50);
  // From the moment somebody is told "joined", nothing may be missing.
  for (const p of [bea, bob])
    p.ws.on('message', (raw) => {
      if (JSON.parse(raw).type === 'joined' && !p.asked) (p.asked = true), ana.send({ type: 'say', room: 'cinema', text: `for ${p === bea ? 'bea' : 'bob'}` });
    });
  await join(ana, 'cinema');
  bea.send({ type: 'join', room: 'cinema' });
  bob.send({ type: 'join', room: 'cinema' });
  await ctx.advance(100);
  const texts = (p) => p.fresh().filter((m) => m.type === 'said').map((m) => m.text);
  const [a, b] = [texts(bea), texts(bob)];
  t.ok(a.includes('for bea') && b.includes('for bob'), 'A message sent right after "joined" is not lost', 'The answer "joined" came before the subscription was active, so the channel had nobody to give the message to. Somebody who joins second has to wait as well.');

  t.equal(bus.channels(), ['room:cinema', 'room:pizza'], 'Only rooms with people in them have a channel');
  amy.send({ type: 'leave', room: 'pizza' });
  ana.terminate();
  await ctx.advance(50);
  t.equal([bus.subscribers('room:pizza'), bus.subscribers('room:cinema')], [1, 1], 'Server A has nobody left in either room, and unsubscribes', `Servers that listen to pizza and cinema: ${bus.subscribers('room:pizza')} and ${bus.subscribers('room:cinema')}; only server B has people.`);
  for (const p of [ben, bea, bob]) p.terminate();
  await ctx.advance(50);
  t.equal(bus.channels(), [], 'Everybody is gone: no subscription is left');
}
