export default async function check(ctx, t) {
  const mod = await ctx.load(['onItemReturned']);
  if (!mod) return;
  const { db } = ctx.world();
  await db.insert('stock', { id: 'mug', left: 10 });
  const handle = (messageId, quantity) => mod.onItemReturned({ db }, { messageId, sku: 'mug', quantity });
  const left = () => db.rows('stock')[0].left;

  if (!ctx.finished(t, await ctx.until(handle('m1', 2)), 'The first event is handled')) return;
  t.equal(left(), 12, '2 mugs come back: 12');
  const again = await ctx.until(handle('m1', 2));
  t.equal([left(), again.error?.code], [12, undefined], 'The same event again: still 12, and no error');
  const both = await ctx.until(Promise.all([handle('m2', 3), handle('m2', 3)]));
  t.equal([left(), both.error?.code], [15, undefined], 'Two copies at the same moment count once');
  await ctx.until(Promise.all([handle('m3', 1), handle('m4', 1)]));
  t.equal(left(), 17, 'Two different events at the same moment both count');

  db.failNext('update', 'stock');
  db.failNext('upsert', 'stock');
  const broken = await ctx.until(handle('m5', 4));
  for (const op of ['update', 'upsert']) await db[op]('stock', { id: 'x', left: 0 }, {}).catch(() => {});
  t.equal(broken.error?.code, 'DB_DOWN', 'When the database fails, the error goes through');
  await ctx.until(handle('m5', 4));
  t.equal(left(), 21, 'Delivered again, the 4 mugs are counted', `${left()} mugs. The id was saved without the change, or the other way round.`);
}
