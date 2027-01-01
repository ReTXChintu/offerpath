import { createServer } from 'node:http';

import { WebSocketServer } from 'ws';

export default async function check(ctx, t) {
  const mod = await ctx.load(['connect']);
  if (!mod) return;
  /** A server behind a line, and what the client did: the waits between its tries. */
  async function world(random = () => 1, onConnection = () => {}) {
    const http = createServer();
    const wss = new WebSocketServer({ server: http });
    wss.on('connection', (ws) => {
      ws.on('error', () => {});
      onConnection(ws);
    });
    const line = await ctx.line(await ctx.listen(http));
    const w = { wss, line, messages: [], stops: [] };
    w.start = () => (w.it = mod.connect(`ws://127.0.0.1:${line.port}`, { onMessage: (d) => w.messages.push(d), onStop: (c) => w.stops.push(c), random }));
    /** The waits before each new try, from now on. */
    w.waits = async (ms) => {
      const from = line.tries.length;
      let last = ctx.clock.now();
      await ctx.advance(ms);
      return line.tries.slice(from).map((at) => {
        const wait = Math.round(at - last);
        last = at;
        return wait;
      });
    };
    return w;
  }

  const a = await world(() => 1, (ws) => ws.send('hello'));
  a.start();
  await ctx.advance(20_000);
  t.equal([a.line.tries.length, a.messages], [1, ['hello']], 'It connects, and onMessage gets the data of a message');
  ctx.trace('the server goes down');
  a.line.down();
  const waits = await a.waits(150_000);
  t.equal(waits.slice(0, 8), [1000, 2000, 4000, 8000, 16_000, 30_000, 30_000, 30_000], 'random() = 1: it waits 1, 2, 4, 8, 16 and then always 30 seconds', `It waited ${ctx.times(waits)}.`);
  ctx.trace('the server is back');
  a.line.up();
  await ctx.advance(31_000);
  t.equal(a.messages.length, 2, 'When the server is back, so is the connection');
  await ctx.advance(12_000);
  a.line.cut();
  const after = await a.waits(5000);
  t.equal(after[0], 1000, 'It was open for more than 10 seconds: the next wait is 1 second again', `It waited ${ctx.times(after)}.`);
  a.it.close();

  const half = await world(() => 0.5);
  half.line.down();
  half.start();
  const jitter = await half.waits(20_000);
  t.equal(jitter.slice(1, 5), [500, 1000, 2000, 4000], 'random() = 0.5: half of each limit', `It waited ${ctx.times(jitter.slice(1))}. Without the random part all browsers come back in the same moment.`);
  half.it.close();
  const stopped = await half.waits(60_000);
  t.equal(stopped.length, 0, '`close()` while it waits: no further try', `It tried ${stopped.length} more time(s).`);

  const sick = await world(() => 1, (ws) => setTimeout(() => ws.close(1011), 200));
  sick.start();
  await ctx.advance(10);
  const short = (await sick.waits(40_000)).slice(0, 4);
  t.ok(short[3] > short[2] && short[2] > short[1] && short[3] >= 8000, 'A server that accepts and drops everybody after a moment: the waits still grow', `The connections were open for 0.2 seconds each, and it waited ${ctx.times(short)}. Such a connection is no success.`);
  sick.it.close();

  const ended = await world();
  ended.start();
  await ctx.advance(15_000);
  ended.it.close();
  await ctx.advance(60_000);
  t.equal([ended.wss.clients.size, ended.line.tries.length], [0, 1], '`close()` on an open connection closes it, and it stays closed', `Open connections: ${ended.wss.clients.size}, connections made: ${ended.line.tries.length}.`);

  const codes = [];
  for (const code of [4401, 1008]) {
    const w = await world(() => 1, (ws) => setTimeout(() => ws.close(code), 100));
    w.start();
    await ctx.advance(60_000);
    codes.push([w.stops, w.line.tries.length]);
    w.it.close();
  }
  t.equal(codes, [[[4401], 1], [[1008], 1]], 'Closed with 4401 or 1008: no new try, and onStop gets the code', `onStop calls and connections made: ${ctx.show(codes)}.`);
}
