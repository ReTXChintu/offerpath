export default async function check(ctx, t) {
  const featureTip = ctx.at('feature/profile');
  t.equal(await ctx.rev('main'), featureTip, 'main is at the feature’s last commit',
    'main should now point to "Add avatar helper", the last commit of feature/profile.');
  t.equal(Number(await ctx.out('rev-list', '--merges', '--count', 'main')), 0, 'No merge commit was made',
    'A fast-forward makes no merge commit. Did you use --no-ff?');
  t.ok(!(await ctx.branches()).includes('feature/profile'), 'feature/profile is deleted', 'Delete the merged branch with git branch -d.');
  t.equal(await ctx.branch(), 'main', 'You are on main');
}
