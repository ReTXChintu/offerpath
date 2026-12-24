export default async function check(ctx, t) {
  const mod = await ctx.load(['setupIndexes']);
  await ctx.call('setupIndexes runs', () => mod.setupIndexes(ctx.db));
  const ttl = (await ctx.indexes('sessions')).find((i) => i.expireAfterSeconds !== undefined);
  if (!ttl) t.fail('sessions has a TTL index', 'No index on sessions has expireAfterSeconds.');
  else {
    t.equal(ttl.key, { lastSeenAt: 1 }, 'The TTL index is on lastSeenAt');
    t.equal(ttl.expireAfterSeconds, 1800, 'Sessions expire after 30 minutes (1800 seconds)', ttl.expireAfterSeconds === 30 ? '30 means 30 seconds: expireAfterSeconds is in seconds.' : undefined);
  }
  const plan = await ctx.explain('users', { city: 'Pune' }, { projection: { _id: 0, email: 1 } });
  t.ok(plan.ixscan, 'The city query uses an index');
  t.equal(plan.docsExamined, 0, 'The query is covered: 0 documents read', `${plan.docsExamined} documents were read. The index must hold the returned field too, not only the filtered one.`);
  t.info('The plan', plan.line);
}
