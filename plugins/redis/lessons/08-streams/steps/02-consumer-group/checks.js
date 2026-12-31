export default async function check(ctx, t) {
  const { publishOrder, createGroup, consume } = await ctx.load(['publishOrder', 'createGroup', 'consume']);
  const { redis, admin } = ctx;
  const pending = async (group) => (await admin.xpending('orders', group))[0];

  await ctx.call('createGroup works before the stream exists', () => createGroup(redis, 'mails'));
  await admin.del('orders');
  for (let i = 1; i <= 3; i++) await ctx.call('publishOrder runs', () => publishOrder(redis, { id: i }));
  await ctx.call('createGroup runs', () => createGroup(redis, 'invoices'));
  await ctx.call('Calling createGroup again is fine', () => createGroup(redis, 'invoices'));

  const seen = [];
  const n = await ctx.call('consume runs', () => consume(redis, 'invoices', 'w1', async (o) => void seen.push(o.id)));
  t.equal([n, seen], [3, [1, 2, 3]], 'Orders from before the group existed are read too, in order');
  t.equal(await pending('invoices'), 0, 'What was handled is acknowledged');
  t.equal((await ctx.attempt(() => consume(redis, 'invoices', 'w1', async () => {}))).value, 0, 'Nothing new: 0, and no error');

  for (let i = 4; i <= 15; i++) await publishOrder(redis, { id: i });
  const w1 = [];
  const w2 = [];
  const during = [];
  await ctx.call('Two workers', () => Promise.all([
    consume(redis, 'invoices', 'w1', async (o) => { during.push(await pending('invoices')); w1.push(o.id); }),
    consume(redis, 'invoices', 'w2', async (o) => void w2.push(o.id)),
  ]));
  t.equal([...w1, ...w2].sort((a, b) => a - b), Array.from({ length: 12 }, (_, i) => i + 4), 'Two workers share the orders: each goes to one of them');
  t.ok(w1.length <= 10 && w2.length <= 10, 'At most 10 at a time');
  t.ok(during[0] >= 1, 'The acknowledgement comes after the work', 'The entry was already acknowledged while the handler was running: a crash there loses the order.');

  await createGroup(redis, 'statistics');
  const other = [];
  await consume(redis, 'statistics', 's1', async (o) => void other.push(o.id));
  t.equal(other.length, 10, 'Another group gets the orders as well');

  for (const id of [20, 21, 22]) await publishOrder(redis, { id });
  const good = [];
  const some = await ctx.call('A handler that throws', () => consume(redis, 'invoices', 'w1', async (o) => {
    if (o.id === 21) throw new Error('printer on fire');
    good.push(o.id);
  }));
  t.equal([some, good], [2, [20, 22]], 'One order fails, the others are handled');
  t.equal(await pending('invoices'), 1, 'The failed one is not acknowledged: it stays pending');

  const fill = admin.pipeline();
  for (let i = 0; i < 1500; i++) fill.xadd('orders', '*', 'data', '{}');
  await fill.exec();
  await publishOrder(redis, { id: 99 });
  const length = await admin.xlen('orders');
  t.ok(length >= 1000 && length <= 1300, 'The stream is kept at about 1,000 entries', `It has ${length} entries${length > 1300 ? ' and keeps growing in memory' : ''}.`);
}
