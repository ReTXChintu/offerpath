export default async function check(ctx, t) {
  const mod = await ctx.load(['createUserIndex']);
  const users = ctx.db.collection('users');
  const before = (await users.indexes()).length;
  await ctx.call('createUserIndex runs', () => mod.createUserIndex(ctx.db));
  t.equal((await users.indexes()).length - before, 1, 'It creates one index');
  const query = { plan: 'pro', age: { $gte: 30 } };
  const plan = await ctx.explain('users', query, { sort: { createdAt: -1 } });
  t.ok(plan.ixscan && !plan.collscan, 'The query uses an index (IXSCAN)', `The plan is ${plan.stages.join(' ← ')}.`);
  t.ok(!plan.sortInMemory, 'No in-memory SORT stage', 'The plan sorts in memory: the range field comes before the sort field. Equality, then Sort, then Range.');
  t.equal(plan.nReturned, await users.countDocuments(query), 'It returns every matching user');
}
