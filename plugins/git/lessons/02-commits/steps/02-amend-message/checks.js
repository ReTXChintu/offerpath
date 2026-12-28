export default async function check(ctx, t) {
  const before = ctx.at('main');
  t.equal(await ctx.subject('HEAD'), 'Fix rounding in invoice total', 'The last commit says "Fix rounding in invoice total"');
  const count = await ctx.count('HEAD');
  t.equal(count, 2, 'Still two commits',
    count > 2 ? `Expected 2 commits, got ${count}: you added a new commit instead of replacing the last one.` : undefined);
  t.equal(await ctx.out('rev-parse', 'HEAD^{tree}'), await ctx.out('rev-parse', `${before}^{tree}`), 'The files are the same as before',
    'Only the message should change, not the files.');
  t.ok((await ctx.rev('HEAD')) !== before, 'It is a new commit (amend makes a new hash)');
}
