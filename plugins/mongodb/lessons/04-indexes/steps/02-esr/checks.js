export default async function check(ctx, t) {
  const mod = await ctx.load(['createOrderIndex']);
  const orders = ctx.db.collection('orders');
  const before = await orders.indexes();
  await ctx.call('createOrderIndex runs', () => mod.createOrderIndex(ctx.db));
  const added = (await orders.indexes()).length - before.length;
  t.equal(added, 1, 'It creates one index');
  const query = { status: 'paid', total: { $gte: 1000 } };
  const plan = await ctx.explain('orders', query, { sort: { createdAt: -1 } });
  t.ok(plan.ixscan && !plan.collscan, 'The query uses an index (IXSCAN)', `The plan is ${plan.stages.join(' ← ')}: no index is used. Start the index with the equality field.`);
  t.ok(!plan.sortInMemory, 'No in-memory SORT stage', 'The plan has a SORT stage: the matches come out of the index in total order, then get sorted in memory. Put the sort field before the range field (ESR).');
  const expected = await orders.find(query).sort({ createdAt: -1 }).hint({ _id: 1 }).toArray();
  t.equal(plan.nReturned, expected.length, `It returns all ${expected.length} matching orders`);
  t.info('The plan', plan.line);
}
