export default async function check(ctx, t) {
  const mod = await ctx.load(['setupOrders', 'listOrders']);
  const orders = ctx.db.collection('orders');
  await ctx.call('setupOrders runs', () => mod.setupOrders(ctx.db));
  t.ok(!ctx.uses(/\.skip\s*\(/), 'No skip', 'Deep pages must be as fast as page 1: use a keyset cursor, not skip.');
  const city = 'Pune';
  const all = (await orders.find({ city }).sort({ createdAt: -1, _id: -1 }).toArray()).map((o) => String(o._id));
  const seen = [];
  let after = null;
  let first = null;
  let shapeOk = true;
  for (let i = 0; i < 100; i++) {
    const page = await ctx.call(`page ${i + 1} runs`, () => mod.listOrders(ctx.db, { city, after, size: 20 }));
    if (!page || !Array.isArray(page.items)) return t.fail('It returns { items, next }', `It returned ${ctx.show(page)}.`);
    first ??= page.items;
    if (page.items.some((o) => Object.keys(o).sort().join() !== '_id,createdAt,status,total')) shapeOk = false;
    seen.push(...page.items.map((o) => String(o._id)));
    if (!page.next) break;
    after = page.next;
  }
  t.equal(seen, all, `Walking the pages gives all ${all.length} Pune orders once, newest first`);
  t.ok(shapeOk, 'Each order has only _id, total, status and createdAt', 'Send only the columns the table shows: project the four fields.');
  const mid = first && first[first.length - 1];
  const cursorFilter = mid ? { city, $or: [{ createdAt: { $lt: mid.createdAt } }, { createdAt: mid.createdAt, _id: { $lt: mid._id } }] } : { city };
  for (const [label, filter] of [['page 1', { city }], ['a later page', cursorFilter]]) {
    const plan = await ctx.explain('orders', filter, { sort: { createdAt: -1, _id: -1 }, limit: 20 });
    t.ok(plan.ixscan && !plan.collscan && !plan.sortInMemory, `The plan for ${label} uses an index and no in-memory SORT`, `The plan for ${label} is ${plan.stages.join(' ← ')}. The index should start with city, then createdAt and _id descending.`);
    t.ok(plan.keysExamined <= 60, `The plan for ${label} reads about one page of keys`, `It examined ${plan.keysExamined} index keys for 20 orders.`);
    if (label === 'a later page') t.info('The plan', plan.line);
  }
}
