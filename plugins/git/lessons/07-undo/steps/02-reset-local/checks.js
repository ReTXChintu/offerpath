export default async function check(ctx, t) {
  const subject = await ctx.subject('main');
  t.equal(subject, 'Add product list', 'main ends at "Add product list"',
    subject === 'Tune the cache' || subject === 'Try a new cache layer' ? 'main still has a cache commit. Go back two commits.' : `main ends at "${subject}". Go back exactly two commits.`);
  t.equal(await ctx.count('main'), 2, 'main has two commits');
  t.ok(!ctx.exists('cache.js'), 'cache.js is gone from the files', 'cache.js is still in your files: the reset should also reset the working tree.');
  t.ok(await ctx.clean(), 'The working tree is clean', `git status shows: ${(await ctx.status()).join(', ')}`);
}
