export default async function check(ctx, t) {
  const count = await ctx.count('HEAD');
  t.equal(count, 2, 'Still two commits',
    count > 2 ? `Expected 2 commits, got ${count}: amend the last commit instead of adding a new one.` : undefined);
  t.equal(await ctx.subject('HEAD'), 'Add login form', 'The message is still "Add login form"');
  t.equal(await ctx.files('HEAD'), ['README.md', 'login.css', 'login.html'], 'The last commit has login.html and login.css');
  t.ok(await ctx.clean(), 'Nothing is left uncommitted', `git status still shows: ${(await ctx.status()).join(', ')}`);
}
