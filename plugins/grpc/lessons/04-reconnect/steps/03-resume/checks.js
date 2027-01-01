import { createServer } from 'node:http';

import { WebSocketServer } from 'ws';

export default async function check(ctx, t) {
  const mod = await ctx.load(['createChat', 'createClient']);
  if (!mod) return;
  const http = createServer();
  const wss = new WebSocketServer({ server: http });
  wss.on('connection', (ws) => ws.on('error', () => {}));
  mod.createChat(wss);
  const port = await ctx.listen(http);
  const person = async (name) => {
    const line = await ctx.line(port);
    const got = [];
    const it = mod.createClient(`ws://127.0.0.1:${line.port}`, (text) => {
      got.push(text);
      ctx.trace(`${name} reads: ${text}`);
    });
    await ctx.advance(10);
    return { line, got, send: (text) => (ctx.trace(`${name} writes: ${text}`), it.send(text)) };
  };
  const ana = await person('ana');
  const ben = await person('ben');

  ana.send('Hi');
  await ctx.advance(10);
  ben.send('Hello Ana');
  await ctx.advance(10);
  t.equal([ana.got, ben.got], [['Hi', 'Hello Ana'], ['Hi', 'Hello Ana']], 'Everybody reads every message, the sender too');

  ctx.trace('ben’s connection breaks');
  ben.line.cut();
  ana.send('Are you there?');
  ana.send('Ben?');
  await ctx.advance(2000);
  t.equal(ben.got.slice(2), ['Are you there?', 'Ben?'], 'Ben was away for a second: he gets what he missed, once', `After his reconnect Ben read ${ctx.show(ben.got.slice(2))}.`);

  ctx.trace('ben’s network is down');
  ben.line.down();
  ben.send('I am in a tunnel');
  ben.send('Back soon');
  await ctx.advance(5000);
  ben.line.up();
  await ctx.advance(2000);
  t.equal(ana.got.slice(4), ['I am in a tunnel', 'Back soon'], 'What Ben wrote without a connection arrives later, in his order', `Ana read ${ctx.show(ana.got.slice(4))}.`);

  ctx.trace('ben’s messages arrive, but every answer to him gets lost');
  ben.line.loseReplies(true);
  ben.send('Two pizzas, please');
  await ctx.advance(100);
  ben.line.cut();
  ben.line.loseReplies(false);
  await ctx.advance(2000);
  t.equal(ana.got.slice(6), ['Two pizzas, please'], 'The confirmation got lost: the message still counts only once', `Ana read ${ctx.show(ana.got.slice(6))}.`);
  t.equal(ben.got.slice(6), ['Two pizzas, please'], 'Ben reads his own message once');

  const sent = ana.got.length;
  const receivedBefore = ben.line.opened.length;
  ben.line.cut();
  await ctx.advance(3000);
  ben.line.cut();
  await ctx.advance(3000);
  t.ok(ana.got.length === sent && ben.line.opened.length === receivedBefore + 2, 'Two more reconnects: nothing old is sent again', `Ana read ${ctx.show(ana.got.slice(sent))} again. A confirmed message has to leave the outbox.`);

  const cleo = await person('cleo');
  await ctx.advance(50);
  t.equal(cleo.got, ana.got, 'Somebody new says hello with 0 and gets the whole conversation');
  for (const p of [ana, ben, cleo]) p.line.down();
}
