export default async function check(ctx, t) {
  t.equal(await ctx.count('HEAD'), 2, 'One new commit on top of "Add price helper"');
  t.equal(await ctx.subject('HEAD'), 'Fix rounding of prices', 'The last commit is "Fix rounding of prices"');
  const files = await ctx.files('HEAD');
  t.ok(!files.includes('debug.log'), 'debug.log is not in the commit',
    'debug.log was committed. Unstage it before you commit (and if it is already committed, amend the commit).');
  t.ok((await ctx.show('HEAD', 'src/price.js'))?.includes('Math.round'), 'The fix in src/price.js is committed',
    'src/price.js in the last commit should have the fix (Math.round). Did you unstage it too?');
  t.ok(ctx.read('debug.log') !== null, 'debug.log is still on disk', 'Keep debug.log on disk: only take it out of the index.');
  t.ok((await ctx.status()).includes('?? debug.log'), 'debug.log is untracked now');
}
