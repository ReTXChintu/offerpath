const UNAVAILABLE = 14;
const INTERNAL = 13;

export default async function check(ctx, t) {
  const mod = await ctx.load(['serviceConfig']);
  if (!mod) return;
  /** The server fails the first `failures` attempts with `code`, or never answers. */
  const plan = { failures: 0, code: UNAVAILABLE, hang: false };
  const attempts = [];
  const handler = (call, callback) => {
    attempts.push(ctx.clock.now());
    if (plan.hang) return;
    if (attempts.length <= plan.failures) return callback({ code: plan.code, details: 'not now' });
    callback(null, { id: call.request.id });
  };
  const { port } = await ctx.rpc({ 'shop.v1.Orders': Object.fromEntries(['GetOrder', 'ListOrders', 'CreateOrder', 'CancelOrder'].map((m) => [m, handler])) });
  const client = await ctx.client('shop.v1.Orders', port, { options: { 'grpc.service_config': JSON.stringify(mod.serviceConfig) } });
  const call = async (method, more) => {
    Object.assign(plan, { failures: 0, code: UNAVAILABLE, hang: false }, more);
    attempts.length = 0;
    const from = ctx.clock.now();
    const r = await ctx.until(client.call(method, { id: 'o1' }), { maxMs: 60_000 });
    return { code: r.stuck ? '(no end after a minute)' : (r.value.error?.code ?? 'OK'), ms: Math.round(r.elapsed), tries: attempts.length, waits: attempts.slice(1).map((at, i) => Math.round(at - attempts[i])), from };
  };

  const ok = await call('GetOrder', { failures: 2 });
  t.equal([ok.code, ok.tries], ['OK', 3], 'GetOrder: UNAVAILABLE twice, and the third attempt works', `It ended with ${ok.code} after ${ok.tries} attempt(s). If nothing of your config seems to work, look at the names: gRPC ignores an entry for a service it doesn’t know.`);
  const four = await call('GetOrder', { failures: 99 });
  t.equal([four.code, four.tries], ['UNAVAILABLE', 4], 'GetOrder: after 4 attempts it gives up', `It ended with ${four.code} after ${four.tries} attempt(s).`);
  // The backoff has a jitter of 20% in both directions.
  const fits = (ms, want) => ms >= want * 0.75 && ms <= want * 1.25;
  t.ok(four.waits.length === 3 && [100, 200, 400].every((ms, i) => fits(four.waits[i], ms)), 'The waits are about 0.1, 0.2 and 0.4 seconds', `They were ${ctx.times(four.waits)}.`);
  const list = await call('ListOrders', { failures: 1 });
  t.equal([list.code, list.tries], ['OK', 2], 'ListOrders is tried again too');
  const bug = await call('GetOrder', { failures: 1, code: INTERNAL });
  t.equal([bug.code, bug.tries], ['INTERNAL', 1], 'INTERNAL is a bug: it isn’t tried again');

  const create = await call('CreateOrder', { failures: 1 });
  const cancel = await call('CancelOrder', { failures: 1 });
  t.equal([create.code, create.tries, cancel.code, cancel.tries], ['UNAVAILABLE', 1, 'UNAVAILABLE', 1], 'CreateOrder and CancelOrder: one attempt only', `CreateOrder was sent ${create.tries} time(s), CancelOrder ${cancel.tries} time(s). If the first one got through after all, there are two orders now.`);

  const slow = await call('GetOrder', { hang: true });
  t.ok(slow.code === 'DEADLINE_EXCEEDED' && slow.ms >= 1900 && slow.ms <= 2100, 'GetOrder: no answer, and it is over after 2 seconds', `${slow.code} after ${slow.ms} ms.`);
  const long = await call('CreateOrder', { hang: true });
  t.ok(long.code === 'DEADLINE_EXCEEDED' && long.ms >= 4900 && long.ms <= 5100, 'CreateOrder: over after 5 seconds', `${long.code} after ${long.ms} ms.`);
}
