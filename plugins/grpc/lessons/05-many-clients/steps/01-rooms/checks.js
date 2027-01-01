import { createServer } from 'node:http';

import { WebSocketServer } from 'ws';

export default async function check(ctx, t) {
  const mod = await ctx.load(['createRooms']);
  if (!mod) return;
  const rooms = mod.createRooms({ mayJoin: (user, room) => room !== 'order:9' || user === 'cleo' });
  const http = createServer();
  const wss = new WebSocketServer({ server: http });
  wss.on('connection', (ws, req) => {
    ws.on('error', () => {});
    rooms.connect(ws, req.url.slice(1));
  });
  const port = await ctx.listen(http);
  const person = (name) => ctx.ws(`ws://127.0.0.1:${port}/${name}`, { name });
  const [ana, ben, cleo] = [await person('ana'), await person('ben'), await person('cleo')];
  const everybody = [ana, ben, cleo];
  /** One person sends one message; returns what each of the three gets. */
  const say = async (who, message) => {
    everybody.forEach((p) => p.fresh());
    who.send(message);
    await ctx.advance(5);
    return everybody.map((p) => p.fresh());
  };

  t.equal(await say(ana, { type: 'join', room: 'order:1' }), [[{ type: 'joined', room: 'order:1' }], [], []], 'Ana joins and is told so');
  await say(ben, { type: 'join', room: 'order:1' });
  await say(cleo, { type: 'join', room: 'order:2' });
  const said = { type: 'said', room: 'order:1', user: 'ana', text: 'Where are you?' };
  t.equal(await say(ana, { type: 'say', room: 'order:1', text: 'Where are you?' }), [[], [said], []], 'Ana writes: Ben gets it, Ana and the other room don’t');
  t.equal(await say(ben, { type: 'join', room: 'order:9' }), [[], [{ type: 'error', error: 'FORBIDDEN', room: 'order:9' }], []], 'Ben guesses a room name he may not see: FORBIDDEN');
  const outside = await say(cleo, { type: 'say', room: 'order:1', text: 'I am not in here' });
  t.equal(outside, [[], [], [{ type: 'error', error: 'NOT_IN_ROOM', room: 'order:1' }]], 'Cleo writes to a room she never joined: NOT_IN_ROOM, and nobody reads it');
  const nowhere = await say(cleo, { type: 'say', room: 'order:77', text: 'Hello?' });
  t.equal([nowhere[2], rooms.names().sort()], [[{ type: 'error', error: 'NOT_IN_ROOM', room: 'order:77' }], ['order:1', 'order:2']], 'A room that doesn’t exist: the same error, and it is not created');

  t.equal(await say(ben, { type: 'leave', room: 'order:1' }), [[{ type: 'left', room: 'order:1', user: 'ben' }], [], []], 'Ben leaves, and Ana is told');
  const twice = await say(ben, { type: 'leave', room: 'order:1' });
  const never = await say(ben, { type: 'leave', room: 'order:2' });
  t.equal([twice, never], [[[], [], []], [[], [], []]], 'Leaving again, or a room he was never in: nobody hears of it');
  await say(ben, { type: 'join', room: 'order:1' });
  await say(ben, { type: 'join', room: 'order:2' });
  everybody.forEach((p) => p.fresh());
  ben.terminate();
  await ctx.advance(10);
  t.equal([ana.fresh(), cleo.fresh()], [[{ type: 'left', room: 'order:1', user: 'ben' }], [{ type: 'left', room: 'order:2', user: 'ben' }]], 'Ben’s connection breaks: both of his rooms are told', 'A browser that disappears doesn’t send "leave" first. Use the `close` event.');
  await say(ana, { type: 'leave', room: 'order:1' });
  cleo.terminate();
  await ctx.advance(10);
  t.equal(rooms.names(), [], 'The last person is gone: no room is left', `names() still has ${ctx.show(rooms.names())}. With a room for each order that is a leak.`);
}
