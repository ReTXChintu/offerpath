export default async function check(ctx, t) {
  const { recover } = await ctx.load(['recover']);
  const { redis, admin } = ctx;
  const read = (consumer, count) => admin.xreadgroup('GROUP', 'invoices', consumer, 'COUNT', count, 'STREAMS', 'orders', '>');
  const pending = async () => (await admin.xpending('orders', 'invoices', '-', '+', 100)).map((row) => row[0]);
  const options = { idleMs: 60_000, maxDeliveries: 3 };

  await admin.xgroup('CREATE', 'orders', 'invoices', '0', 'MKSTREAM');
  const ids = [];
  for (let i = 1; i <= 6; i++) ids.push(await admin.xadd('orders', '*', 'data', JSON.stringify({ id: i })));
  // Orders 1 to 4 went to a worker that died two minutes ago; 5 is being worked on right now; 6 is new.
  await read('dead-worker', 4);
  for (const [i, count] of [[0, 1], [1, 2], [2, 3], [3, 1]])
    await admin.xclaim('orders', 'invoices', 'dead-worker', 0, ids[i], 'IDLE', 120_000, 'RETRYCOUNT', count, 'JUSTID');
  await read('busy-worker', 1);

  const seen = [];
  const result = await ctx.call('recover runs', () => recover(redis, 'invoices', 'w2', async (order) => {
    seen.push(order.id);
    if (order.id === 4) throw new Error('still broken');
  }, options));
  t.ok(seen.includes(1) && seen.includes(2), 'The dead worker’s orders are taken over', `The handler got ${ctx.show(seen)}; orders 1 and 2 were left behind.`);
  t.ok(!seen.includes(5), 'An order somebody is working on right now is left alone', 'Order 5 was handled twice at the same time: it has been pending for a moment only.');
  t.ok(!seen.includes(3), 'An order that was delivered 3 times already is not tried again', 'Order 3 has brought down three workers. Trying it again brings down the fourth.');
  t.ok(!seen.includes(6), 'New orders are not its business', 'It read new entries. Those belong to the normal reading.');
  t.equal(result, { handled: 2, dead: 1 }, 'It returns { handled: 2, dead: 1 }');
  const deadLetters = (await admin.xrange('orders:dead', '-', '+')).map(([, fields]) => fields);
  t.equal(deadLetters, [['data', '{"id":3}']], 'Order 3 is in orders:dead, with its data');
  t.equal(await pending(), [ids[3], ids[4]], 'Still pending: 4, whose handler threw, and 5, in progress');

  t.equal(await ctx.call('Right after', () => recover(redis, 'invoices', 'w3', async () => {}, options)), { handled: 0, dead: 0 }, 'Called again at once: nothing to do');

  const many = admin.pipeline();
  for (let i = 100; i < 350; i++) many.xadd('orders', '*', 'data', JSON.stringify({ id: i }));
  await many.exec();
  const rest = (await read('dead-worker', 500))[0][1].map(([id]) => id);
  await admin.xclaim('orders', 'invoices', 'dead-worker', 0, ...rest, 'IDLE', 120_000, 'RETRYCOUNT', 1, 'JUSTID');
  t.equal((await ctx.call('Many at once', () => recover(redis, 'invoices', 'w2', async () => {}, options))).handled, 251, 'A dead worker with 251 orders: all of them are taken over', 'One call takes over only part of them. The cursor in the answer says whether there is more.');
}
