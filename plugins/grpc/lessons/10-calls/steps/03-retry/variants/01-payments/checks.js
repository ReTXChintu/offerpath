export default async function check(ctx, t) {
  const mod = await ctx.load(['serviceConfig']);
  if (!mod) return;
  const plan = { failures: 0, code: 14, hang: false };
  const attempts = [];
  const handler = (call, callback) => {
    attempts.push(ctx.clock.now());
    if (plan.hang) return;
    if (attempts.length <= plan.failures) return callback({ code: plan.code, details: 'not now' });
    callback(null, { id: call.request.id });
  };
  const { port } = await ctx.rpc({ 'bank.v1.Payments': Object.fromEntries(['GetPayment', 'Transfer', 'CancelPayment'].map((m) => [m, handler])) });
  const client = await ctx.client('bank.v1.Payments', port, { options: { 'grpc.service_config': JSON.stringify(mod.serviceConfig) } });
  const call = async (method, more) => {
    Object.assign(plan, { failures: 0, code: 14, hang: false }, more);
    attempts.length = 0;
    const r = await ctx.until(client.call(method, { id: 'p1' }), { maxMs: 60_000 });
    return { code: r.stuck ? '(no end)' : (r.value.error?.code ?? 'OK'), ms: Math.round(r.elapsed), tries: attempts.length, waits: attempts.slice(1).map((at, i) => Math.round(at - attempts[i])) };
  };
  const ends = (r, ms) => r.code === 'DEADLINE_EXCEEDED' && Math.abs(r.ms - ms) <= 100;

  const busy = [await call('GetPayment', { failures: 2 }), await call('GetPayment', { failures: 1, code: 8 })];
  t.equal(busy.map((r) => [r.code, r.tries]), [['OK', 3], ['OK', 2]], 'GetPayment: UNAVAILABLE and RESOURCE_EXHAUSTED are tried again');
  const full = await call('GetPayment', { failures: 99 });
  t.equal([full.code, full.tries], ['UNAVAILABLE', 3], 'GetPayment: three attempts, and no more');
  t.ok(full.waits.length === 2 && Math.abs(full.waits[0] - 500) <= 125 && Math.abs(full.waits[1] - 1500) <= 375, 'GetPayment: the waits are about 0.5 and 1.5 seconds', `They were ${ctx.times(full.waits)}.`);
  t.equal((await call('GetPayment', { failures: 1, code: 13 })).tries, 1, 'GetPayment: INTERNAL isn’t tried again');
  const once = [await call('Transfer', { failures: 1 }), await call('CancelPayment', { failures: 1 })];
  t.equal(once.map((r) => r.tries), [1, 1], 'Transfer and CancelPayment: one attempt only');
  const limits = [await call('GetPayment', { hang: true }), await call('Transfer', { hang: true }), await call('CancelPayment', { hang: true })];
  t.ok(ends(limits[0], 4000) && ends(limits[1], 8000) && ends(limits[2], 1000), 'Without an answer they are over after 4, 8 and 1 seconds', `They ended after ${limits.map((r) => `${r.ms} ms (${r.code})`).join(', ')}.`);
}
