export default async function check(ctx, t) {
  const mod = await ctx.load(['startBilling']);
  if (!mod) return;
  const w = ctx.world();
  const start = async (server, seconds = 1) => {
    const p = await w.process();
    const billed = [];
    const bill = async (order) => {
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
      billed.push(order.id);
    };
    const consumer = p.kafka.consumer({ groupId: 'billing' });
    const r = await ctx.until(mod.startBilling({ consumer, bill }));
    return { ...p, server, billed, consumer, ok: ctx.finished(t, r, 'The consumer starts') };
  };
  const orders = (...ids) => w.kafka.put('orders', ...ids.map((id) => ({ key: id, value: { id } })));

  const a = await start('A');
  if (!a.ok) return;
  orders('o1', 'o2', 'o3');
  await ctx.run();
  t.equal(a.billed, ['o1', 'o2', 'o3'], 'Three orders are billed', w.kafka.errors.length ? `The handler threw: ${ctx.describe(w.kafka.errors[0])}` : undefined);
  t.equal(w.kafka.committed('billing', 'orders'), [3], 'After the offsets 0, 1 and 2, the committed offset is 3: the next one to read',
    `The committed offset is ${ctx.show(w.kafka.committed('billing', 'orders')[0])}. It says where to go on reading.`);
  await ctx.until(a.consumer.disconnect());

  const b = await start('B');
  await ctx.run();
  t.equal(b.billed, [], 'After a restart nothing is billed again', `${b.billed.join(', ')} was billed again. The committed offset points at a message that is already done.`);
  orders('o4', 'o5');
  await ctx.clock.advance(500);
  t.equal(w.kafka.committed('billing', 'orders'), [3], 'While o4 is being billed, it is not committed yet');
  b.kill();
  const c = await start('C');
  await ctx.run();
  t.equal(c.billed, ['o4', 'o5'], 'Server B dies while it bills o4: server C bills o4 and o5', c.billed.includes('o4') ? undefined : 'o4 was never billed: it was committed before the work was done.');
  t.equal(w.kafka.committed('billing', 'orders'), [5], 'In the end 5 is committed');
}
