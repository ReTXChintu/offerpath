export default async function check(ctx, t) {
  const mod = await ctx.load(['createOrdersClient']);
  if (!mod) return;
  const Orders = (await ctx.protos())?.service('shop.v1.Orders');
  if (!Orders) return;
  /** Three servers, each behind a network of its own. */
  const servers = [];
  for (let i = 0; i < 3; i++) {
    const s = { calls: 0 };
    const count = (call, callback) => {
      s.calls += 1;
      setTimeout(() => callback(null, { id: call.request.id }), 5);
    };
    const { port } = await ctx.rpc({ 'shop.v1.Orders': { GetOrder: count, CreateOrder: count } });
    s.line = await ctx.line(port);
    servers.push(s);
  }
  const client = mod.createOrdersClient(Orders, servers.map((s) => `127.0.0.1:${s.line.port}`));
  if (!t.ok(typeof client?.GetOrder === 'function', 'createOrdersClient returns a client', 'Return the client.')) return;
  /** `n` calls, one after the other; how many failed, and who answered. */
  const calls = async (n, method = 'GetOrder') => {
    servers.forEach((s) => (s.calls = 0));
    const failed = [];
    for (let i = 0; i < n; i++) {
      const r = await ctx.until(
        new Promise((resolve) => client[method]({ id: `o${i}` }, { deadline: new Date(ctx.clock.now() + 2000) }, (e) => resolve(e))),
      );
      if (r.value) failed.push(r.value.details);
    }
    return { failed, spread: servers.map((s) => s.calls) };
  };

  await calls(3);
  await ctx.advance(100);
  const even = await calls(30);
  ctx.trace(`30 calls: the three servers got ${even.spread.join(', ')}`);
  t.ok(even.failed.length === 0 && even.spread.every((n) => n >= 9 && n <= 11), '30 calls are spread evenly over the three servers', `The servers got ${even.spread.join(', ')} of 30 calls${even.failed.length ? `, and ${even.failed.length} failed: ${even.failed[0]}` : ''}.`);
  t.ok(servers.every((s) => s.line.opened.length === 1), 'All calls share one connection to each server', `Connections opened: ${servers.map((s) => s.line.opened.length).join(', ')}.`);

  ctx.trace('server 2 is restarted: its connections break');
  servers[1].line.down();
  const without = await calls(20);
  ctx.trace(`20 calls: ${without.spread.join(', ')}`);
  t.ok(without.failed.length === 0 && without.spread[0] >= 8 && without.spread[2] >= 8, 'A server is down: the two others take over, and no call fails', `The servers got ${without.spread.join(', ')} of 20 calls, and ${without.failed.length} failed${without.failed[0] ? `: ${without.failed[0]}` : ''}.`);
  servers[1].line.up();
  await ctx.advance(60_000);
  const back = await calls(30);
  ctx.trace(`server 2 is back. 30 calls: ${back.spread.join(', ')}`);
  t.ok(back.spread.every((n) => n >= 9), 'It is back: a minute later it gets its share again', `The servers got ${back.spread.join(', ')} of 30 calls.`);

  ctx.trace('server 3 vanishes: its connection is silent');
  servers[2].line.freeze();
  // Traffic goes on; for some seconds a third of it is lost.
  const vanished = ctx.clock.now();
  let lost = 0;
  while (ctx.clock.now() - vanished < 20_000) {
    lost += (await calls(1)).failed.length;
    await ctx.advance(300);
  }
  const silent = await calls(20);
  ctx.trace(`in the first 20 s ${lost} calls failed; after that 20 calls: ${silent.spread.join(', ')}, ${silent.failed.length} failed`);
  t.ok(silent.failed.length === 0, 'A server goes silent: 20 seconds later it is dropped, and no call is sent into the void any more', `${silent.failed.length} of 20 calls waited for their deadline: ${silent.failed[0]}. Nobody had asked that server if it is still there.`);

  servers.forEach((s) => s.line.down());
  const from = servers.reduce((n, s) => n + s.calls, 0);
  const none = await ctx.until(new Promise((resolve) => client.GetOrder({ id: 'x' }, { deadline: new Date(ctx.clock.now() + 5000) }, (e) => resolve(e?.code))));
  t.ok([14, 4].includes(none.value) && from === servers.reduce((n, s) => n + s.calls, 0), 'All servers are down: the call ends with an error, and not never');
  client.close();
}
