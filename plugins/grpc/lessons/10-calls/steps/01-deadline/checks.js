export default async function check(ctx, t) {
  const mod = await ctx.load(['call', 'createHandlers']);
  if (!mod) return;
  /** A service that takes its time and notes what it saw. */
  const calls = [];
  const plan = { GetOrder: {}, GetStock: {} };
  const service = (name, reply) => ({
    [name](call, callback) {
      const { ms = 20, fail } = plan[name];
      const left = call.getDeadline();
      const entry = { name, at: ctx.clock.now(), left: left === Infinity ? Infinity : Math.round(Number(left) - ctx.clock.now()), cancelledAt: null, answered: false };
      calls.push(entry);
      call.on('cancelled', () => entry.answered || (entry.cancelledAt ??= ctx.clock.now() - entry.at));
      setTimeout(() => {
        entry.answered = true;
        callback(fail ?? null, fail ? undefined : reply);
      }, ms);
    },
  });
  const back = async (name, handlers) => (await ctx.client(name, (await ctx.rpc({ [name]: handlers })).port, { trace: () => {} })).client;
  const orders = await back('shop.v1.Orders', service('GetOrder', { status: 'COOKING' }));
  const stock = await back('shop.v1.Stock', service('GetStock', { inStock: 7 }));
  const { port } = await ctx.rpc({ 'shop.v1.Shop': mod.createHandlers({ orders, stock }) });
  const client = await ctx.client('shop.v1.Shop', port);
  const visit = async (options = {}) => {
    calls.length = 0;
    const r = (await ctx.until(client.call('GetPage', { id: 'o1' }, { deadlineMs: 10_000, ...options }))).value;
    await ctx.advance(5);
    return { ...r, seen: Object.fromEntries(calls.map((c) => [c.name, c])) };
  };
  const answer = (r) => r.value ?? `${r.error?.code}: ${r.error?.details}`;

  const good = await visit();
  t.equal(answer(good), { status: 'COOKING', inStock: 7, stockKnown: true }, 'Both services answer: the page is complete');
  plan.GetOrder = { ms: 200 };
  plan.GetStock = { ms: 200 };
  const both = await visit();
  t.ok(both.at < 300, 'The two calls run at the same time', `Each service took 200 ms, and the page took ${both.at} ms.`);
  const { GetOrder: o, GetStock: s } = both.seen;
  t.ok(o?.left <= 2000 && o.left > 1900 && s?.left <= 300 && s.left > 200, 'Each call has its own limit: 2000 ms for the order, 300 ms for the stock', `The services saw a remaining time of ${o?.left} ms and ${s?.left} ms.`);

  plan.GetStock = { ms: 5000 };
  const slow = await visit();
  t.equal([answer(slow), slow.at <= 400], [{ status: 'COOKING', inStock: 0, stockKnown: false }, true], 'The stock is too slow: the page comes after about 300 ms, without it', `After ${slow.at} ms the answer was ${ctx.show(answer(slow))}.`);
  plan.GetStock = { fail: { code: 13, details: 'bug' } };
  t.equal(answer(await visit()), { status: 'COOKING', inStock: 0, stockKnown: false }, 'The stock service fails: the same');

  plan.GetStock = {};
  plan.GetOrder = { fail: { code: 5, details: 'There is no order o1.' } };
  t.equal(answer(await visit()), 'NOT_FOUND: There is no order o1.', 'The order service says NOT_FOUND, and so does the page');
  plan.GetOrder = { ms: 60_000 };
  const stuck = await visit();
  t.ok(stuck.error?.code === 'DEADLINE_EXCEEDED' && stuck.at <= 2100, 'The order service hangs: after 2 seconds it is over', `After ${stuck.at} ms the answer was ${ctx.show(answer(stuck))}.`);

  plan.GetOrder = { ms: 60_000 };
  plan.GetStock = { ms: 60_000 };
  const hurry = await visit({ deadlineMs: 150 });
  t.ok(hurry.seen.GetOrder?.left <= 150 && hurry.seen.GetStock?.left <= 150, 'The caller has only 150 ms: the services behind are told so', `The services saw a remaining time of ${hurry.seen.GetOrder?.left} ms and ${hurry.seen.GetStock?.left} ms.`);

  calls.length = 0;
  const left = client.client.GetPage({ id: 'o1' }, () => {});
  await ctx.advance(50);
  left.cancel();
  await ctx.advance(10);
  const stopped = calls.map((c) => c.cancelledAt);
  t.ok(stopped.length === 2 && stopped.every((at) => at !== null && at <= 60), 'The caller cancels: both calls behind are cancelled at once', `The two services worked on for a caller who had left. They noticed after: ${ctx.show(stopped)} ms.`);
  await ctx.advance(70_000);
}
