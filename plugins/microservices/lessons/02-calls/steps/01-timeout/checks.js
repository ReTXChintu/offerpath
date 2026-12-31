export default async function check(ctx, t) {
  const mod = await ctx.load(['requestWithTimeout']);
  if (!mod) return;
  const w = ctx.world();
  w.net.register('pricing', async (req) => (req.path === '/none' ? { status: 404 } : { body: { sku: 'mug', price: 450 } }));
  const ask = (path, ms) => ctx.until(mod.requestWithTimeout(w.net, 'pricing', { method: 'GET', path }, ms));

  w.net.latency('pricing', 200);
  const ok = await ask('/mug', 1000);
  if (!ctx.finished(t, ok, 'An answer after 200 ms arrives')) return;
  t.equal(ok.value?.body, { sku: 'mug', price: 450 }, 'An answer after 200 ms arrives (timeout: 1000 ms)');
  t.equal(ok.elapsed, 200, 'It does not wait longer than the answer takes');

  w.net.latency('pricing', 60_000);
  const slow = await ask('/mug', 1000);
  t.equal(slow.error?.code, 'TIMEOUT', 'No answer in 1000 ms: it rejects with the code TIMEOUT',
    slow.value ? `It waited ${slow.elapsed / 1000} seconds for the answer. One slow service now makes yours slow too.` : slow.error ? `It rejected with ${ctx.show(slow.error.code ?? slow.error.name)}. Throw your own error with code 'TIMEOUT'.` : undefined);
  t.equal(slow.elapsed, 1000, 'It gives up after exactly 1000 ms of (virtual) time');
  t.ok(slow.error?.message?.includes('pricing'), 'The message names the service', `The message is ${ctx.show(slow.error?.message)}. In a log you want to know which service was slow.`);
  t.equal(w.net.calls('pricing')[1]?.outcome, 'aborted', 'The request is cancelled, not only ignored',
    'The request is still open in the background. Give the network client a signal, so that the connection is closed.');

  w.net.heal('pricing');
  const missing = await ask('/none', 1000);
  t.equal([missing.error?.status, missing.error?.code], [404, undefined], 'A 404 passes through unchanged');
  w.net.down('pricing');
  t.equal((await ask('/mug', 1000)).error?.code, 'ECONNREFUSED', 'A refused connection passes through unchanged');
}
