export default async function check(ctx, t) {
  const mod = await ctx.load(['readOrder']);
  if (!mod) return;
  const { db, net } = ctx.world();
  const row = (version, address) => ({ id: 'o1', version, address });
  await db.insert('order_list', row(3, 'Old Street 1'));
  net.register('orders', async (req) => (req.path === '/orders/o1' ? { body: { ...row(5, 'New Street 5'), from: 'owner' } } : { body: { id: 'o9', version: 1, from: 'owner' } }));
  const read = (id, options) => ctx.until(mod.readOrder({ db, net }, id, options));

  const plain = await read('o1', {});
  if (!ctx.finished(t, plain, 'A normal read')) return;
  t.equal([plain.value, plain.elapsed], [row(3, 'Old Street 1'), 0], 'Without minVersion it returns what the read model has, at once');
  t.equal((await read('nothing', {})).value, null, 'An order the read model does not know is null');
  const fresh = await read('o1', { minVersion: 3, waitMs: 1000 });
  t.equal([fresh.value?.version, fresh.elapsed], [3, 0], 'If the read model has the version already, there is no waiting');

  setTimeout(() => db.upsert('order_list', row(4, 'New Street 4')), 320);
  const soon = await read('o1', { minVersion: 4, waitMs: 1000 });
  t.equal(soon.value?.address, 'New Street 4', 'The event arrives after 320 ms: the user sees the new address', `The user sees ${ctx.show(soon.value?.address)} and thinks that the change was lost.`);
  t.equal([soon.elapsed, net.calls('orders').length], [350, 0], 'It looks every 50 ms (so it answers after 350 ms) and leaves the owner alone');

  const behind = await read('o1', { minVersion: 5, waitMs: 1000 });
  t.equal([behind.value?.from, behind.value?.version], ['owner', 5], 'The read model does not catch up: the owner is asked', behind.stuck ? 'It waits for ever.' : undefined);
  t.ok(behind.elapsed >= 950 && behind.elapsed <= 1050, 'And it is asked after about waitMs (1000 ms)', `It took ${behind.elapsed} ms.`);
  const missing = await read('o9', { minVersion: 1, waitMs: 100 });
  t.equal(missing.value?.from, 'owner', 'A row that is not there yet counts as behind');
}
