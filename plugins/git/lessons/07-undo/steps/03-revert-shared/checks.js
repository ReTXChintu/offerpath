// Shared by the step and its variant (revert.json: the bad commit, the file it changed and its old text).
export default async function check(ctx, t) {
  const { bad, file, restored, keep } = JSON.parse(ctx.step.extra['revert.json']);
  t.ok(ctx.state() !== 'revert', 'No revert is in progress');
  t.ok(await ctx.isAncestor(ctx.at('main'), 'main'), 'History was not rewritten: every pushed commit is still on main',
    'Pushed commits disappeared from main. On a shared branch, add a revert commit instead of resetting.');
  t.equal(await ctx.subject('main'), `Revert "${bad}"`, `The new last commit is Revert "${bad}"`);
  t.equal(await ctx.count(`${ctx.at('main')}..main`), 1, 'Exactly one new commit');
  t.equal(await ctx.show('main', file), restored, `${file} is back to its old version`);
  t.ok((await ctx.files('main')).includes(keep), `${keep} (from a later commit) is still there`, `Only "${bad}" should be undone.`);
  const remote = await ctx.origin('rev-parse', 'main');
  t.equal(remote.out, await ctx.rev('main'), 'origin has your new main', 'Push main to origin after the revert.');
}
