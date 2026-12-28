export default async function check(ctx, t) {
  const B = 'release/2.4';
  const merge = ctx.at(B);
  t.ok(ctx.state() !== 'revert', 'No revert is in progress');
  t.ok(await ctx.isAncestor(merge, B), 'Pushed history was not rewritten', 'The merge commit is gone from release/2.4: it was pushed, so revert it instead of resetting.');
  t.equal(await ctx.subject(B), "Revert \"Merge branch 'feature/beta-checkout' into release/2.4\"", 'The last commit reverts the merge',
    'The last commit of release/2.4 should be the revert of the merge. A merge commit needs the -m 1 option to be reverted.');
  t.equal(await ctx.out('rev-parse', `${B}^{tree}`), await ctx.out('rev-parse', `${merge}^1^{tree}`), 'The files are exactly as before the merge',
    'The files differ from release/2.4 before the merge. Revert the whole merge, with parent 1 as the main line.');
  t.ok(!(await ctx.files(B)).includes('one-click.js'), 'one-click.js is gone', 'one-click.js (from the unfinished feature) is still on release/2.4.');
  const remote = await ctx.origin('rev-parse', B);
  t.equal(remote.out, await ctx.rev(B), 'origin has the new release/2.4', 'Push release/2.4 to origin.');
}
