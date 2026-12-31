export default async function check(ctx, t) {
  const mod = await ctx.load(['placeOrder']);
  if (!mod) return;
  const w = ctx.world();
  const inventoryDb = w.createDb();
  // The inventory service. The column has already been renamed: `left` is now `available`.
  await inventoryDb.insert('stock', { id: 'mug', available: 3 });
  w.net.register('inventory', async (req) => {
    if (req.method !== 'POST' || req.path !== '/reservations') return { status: 404 };
    const { orderId, sku, quantity } = req.body ?? {};
    if (!orderId || !(quantity > 0)) return { status: 400, body: { error: 'orderId, sku and quantity are required' } };
    const row = await inventoryDb.get('stock', sku);
    if (!row || row.available < quantity) return { status: 409, body: { error: 'not enough' } };
    await inventoryDb.update('stock', sku, (r) => ({ available: r.available - quantity }));
    return { status: 201 };
  });
  const place = (order) => ctx.until(mod.placeOrder({ db: w.db, net: w.net, inventoryDb }, order));

  const ok = await place({ id: 'o1', sku: 'mug', quantity: 2 });
  if (!ctx.finished(t, ok, 'placeOrder answers')) return;
  t.equal(ok.value, { status: 201, body: { id: 'o1', status: 'placed' } }, 'An order for 2 mugs is placed, after inventory renamed its column',
    ok.value?.status === 409 ? 'It said "out of stock" although 3 are there: the inventory team renamed the column your code reads. Ask their API instead of their table.' : undefined);
  t.equal(inventoryDb.rows('stock')[0].available, 1, 'Inventory reserved the 2 mugs (1 is left)');
  t.equal(w.db.rows('orders'), [{ id: 'o1', sku: 'mug', quantity: 2, status: 'placed' }], 'The order is saved');
  const none = await place({ id: 'o2', sku: 'mug', quantity: 2 });
  t.equal(none.value, { status: 409, body: { error: 'out of stock' } }, 'Too many: 409, out of stock', none.error ? `It threw: ${ctx.describe(none.error)}` : undefined);
  w.net.down('inventory');
  const down = await place({ id: 'o3', sku: 'mug', quantity: 1 });
  t.equal(down.value, { status: 503, body: { error: 'try again later' } }, 'Inventory is down: 503, not "out of stock"', down.error ? `It threw: ${ctx.describe(down.error)}` : undefined);
  t.equal(w.db.rows('orders').map((o) => o.id), ['o1'], 'No order is saved without a reservation');
}
