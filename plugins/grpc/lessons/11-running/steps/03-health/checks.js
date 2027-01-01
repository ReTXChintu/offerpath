const HEALTH = 'grpc.health.v1.Health';
const ORDERS = 'shop.v1.Orders';

export default async function check(ctx, t) {
  const mod = await ctx.load(['createHealth', 'shutdown']);
  if (!mod) return;
  const quiet = { trace: () => {} };
  const health = mod.createHealth();
  /** A server with one slow method and one stream that never ends. */
  const start = async (h, slowMs) => {
    const orders = {
      GetOrder: (call, callback) => setTimeout(() => callback(null, { id: call.request.id }), call.request.id === 'slow' ? slowMs : 5),
      WatchOrder: (call) => call.write({ id: call.request.id }),
    };
    const { server, port } = await ctx.rpc({ [HEALTH]: h.handlers, [ORDERS]: orders });
    return { server, port, health: await ctx.client(HEALTH, port), orders: await ctx.client(ORDERS, port, quiet) };
  };
  const a = await start(health, 3000);
  const ask = async (service = '') => {
    const r = (await ctx.until(a.health.call('Check', { service }, { deadlineMs: 1000 }))).value;
    return r.value?.status ?? r.error.code;
  };

  t.equal(await ask(), 'SERVING', 'Check: the server as a whole is SERVING from the start');
  t.equal(await ask('shop.v1.Nope'), 'NOT_FOUND', 'Check: a service nobody has set is NOT_FOUND');
  health.set(ORDERS, 'NOT_SERVING');
  t.equal([await ask(ORDERS), await ask()], ['NOT_SERVING', 'SERVING'], 'Check: each service has a status of its own');

  const watch = a.health.open('Watch', { service: ORDERS });
  const unknown = a.health.open('Watch', { service: 'later' });
  const two = a.health.open('Watch', { service: ORDERS });
  await ctx.advance(10);
  health.set(ORDERS, 'SERVING');
  health.set('later', 'SERVING');
  await ctx.advance(10);
  const list = (w) => w.data().map((m) => m.status);
  t.equal(list(watch), ['NOT_SERVING', 'SERVING'], 'Watch: the status now, and then each change');
  t.equal([list(unknown), unknown.status], [['SERVICE_UNKNOWN', 'SERVING'], null], 'Watch: an unknown service is SERVICE_UNKNOWN until somebody sets it');
  two.cancel();
  await ctx.advance(10);
  const errors = ctx.logs().length;
  health.set(ORDERS, 'NOT_SERVING');
  await ctx.advance(10);
  t.equal([list(watch).at(-1), list(two).length, ctx.logs().length - errors], ['NOT_SERVING', 2, 0], 'Watch: one caller leaves, the other still hears every change');
  watch.cancel();
  unknown.cancel();
  await ctx.advance(10);

  // The shutdown: a call that needs 3 seconds, and a stream without an end.
  const begin = ctx.clock.now();
  const since = () => ctx.clock.now() - begin;
  const slow = a.orders.call('GetOrder', { id: 'slow' });
  const stream = a.orders.open('WatchOrder', { id: 'o1' });
  await ctx.advance(10);
  let over = null;
  mod.shutdown({ server: a.server, health, drainMs: 2000, graceMs: 10_000 }).then(() => (over = since()), (e) => (over = ctx.describe(e)));
  await ctx.advance(10);
  ctx.trace('SIGTERM');
  t.equal(await ask(), 'NOT_SERVING', 'Shutdown: the health check says NOT_SERVING at once');
  const during = (await ctx.until(a.orders.call('GetOrder', { id: 'o2' }, { deadlineMs: 1000 }))).value;
  t.equal(during.value, { id: 'o2' }, 'Shutdown: a new call in the first 2 seconds still gets its answer', `It got ${during.error?.code}. The load balancer doesn’t know yet, and still sends you calls.`);
  const late = (await ctx.until(slow)).value;
  t.equal(late.value, { id: 'slow' }, 'Shutdown: a call that is running may finish', `The client got ${late.error?.code}: ${late.error?.details}`);
  const other = await ctx.client(ORDERS, a.port, quiet);
  const refused = (await ctx.until(other.call('GetOrder', { id: 'o3' }, { deadlineMs: 500 }))).value;
  t.ok(refused.error !== undefined, 'Shutdown: after that, a new client gets no answer any more', 'The server still takes new calls.');
  t.ok(over === null && stream.status === null, 'Shutdown: the stream is still open, so it isn’t over yet');
  await ctx.advance(12_500 - since());
  t.ok(stream.status !== null, 'Shutdown: 10 seconds later the stream is ended as well', 'This stream would be open for days. Your deploy waits for it until Kubernetes kills the process.');
  t.ok(typeof over === 'number' && over <= 12_200, 'Shutdown: then the promise resolves', typeof over === 'string' ? over : over === null ? 'It is still pending.' : `It resolved after ${over} ms.`);

  const quick = await start(mod.createHealth(), 10);
  await ctx.until(quick.orders.call('GetOrder', { id: 'o1' }));
  const h = mod.createHealth();
  const r = await ctx.until(mod.shutdown({ server: quick.server, health: h, drainMs: 2000, graceMs: 10_000 }));
  quick.orders.close();
  t.ok(r.elapsed >= 2000 && r.elapsed < 3000 && ctx.clock.pending() === 0, 'Shutdown: with nothing running it is over right after the first 2 seconds', `It took ${r.elapsed} ms, and ${ctx.clock.pending()} timer(s) still run.`);
}
