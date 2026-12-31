export default async function check(ctx, t) {
  const { setTags, findByTags } = await ctx.load(['setTags', 'findByTags']);
  const { redis, admin, wire } = ctx;
  const members = async (key) => (await admin.smembers(key)).sort();

  await ctx.call('setTags runs', () => setTags(redis, 1, ['redis', 'node']));
  await setTags(redis, 2, ['redis', 'python']);
  await setTags(redis, 10, ['node', 'redis', 'queues']);
  t.equal(await members('tag:redis'), ['1', '10', '2'], 'tag:redis holds the ids of its articles');
  t.equal(await members('article:1:tags'), ['node', 'redis'], 'article:1:tags holds its tags');
  t.equal(await ctx.call('findByTags runs', () => findByTags(redis, ['redis', 'node'])), ['1', '10'], 'Only articles with both tags, sorted by number');
  t.equal(await findByTags(redis, ['redis', 'cooking']), [], 'A tag nobody uses finds nothing');

  await setTags(redis, 1, ['node', 'testing']);
  t.equal(await members('article:1:tags'), ['node', 'testing'], 'New tags replace the old ones');
  t.equal(await members('tag:redis'), ['10', '2'], 'The article is gone from the tag it lost', 'tag:redis still lists article 1: a search finds an article that no longer has the tag.');
  t.equal(await members('tag:testing'), ['1'], 'And is in the tag it got');
  await ctx.call('An article without tags', () => setTags(redis, 2, []));
  t.equal([await admin.exists('article:2:tags'), await members('tag:redis')], [0, ['10']], 'An empty list of tags cleans everything up');

  await admin.sadd('tag:big', Array.from({ length: 5000 }, (_, i) => i));
  await admin.sadd('tag:small', 4999, 6000);
  wire.reset();
  t.equal(await findByTags(redis, ['big', 'small']), ['4999'], 'A big and a small tag together');
  t.ok(!wire.commands.some((c) => c.name === 'smembers' || c.name === 'sscan'), 'The server compares, not your code',
    'Your code fetched all 5,000 ids to find one. Let Redis do the comparing.');
}
