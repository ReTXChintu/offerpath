export default async function check(ctx, t) {
  const mod = await ctx.load(['createUserIndexes']);
  const one = await ctx.db.collection('users').findOne({}, { skip: 3 });
  const target = one.email;
  const before = await ctx.explain('users', { email: target });
  t.info('Before: a full scan', before.line);
  await ctx.call('createUserIndexes runs', () => mod.createUserIndexes(ctx.db));
  const after = await ctx.explain('users', { email: target });
  t.ok(after.ixscan && !after.collscan, 'find({ email }) uses an index (IXSCAN)', `The plan is still ${after.stages.join(' ← ')}. Did you await createIndex, and is the key the email field?`);
  t.equal(after.docsExamined, 1, '1 document examined for 1 returned', `${after.docsExamined} documents were examined.`);
  t.info('After', after.line);
  const dup = await ctx.attempt(() => ctx.db.collection('users').insertOne({ name: 'Copy', email: target }));
  t.ok(dup.error && dup.error.code === 11000, 'A duplicate email is rejected (E11000)', 'A second user with the same email was saved. Make the index unique.');
}
