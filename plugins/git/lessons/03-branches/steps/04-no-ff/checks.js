export default async function check(ctx, t) {
  const parents = await ctx.parents('main');
  if (!t.equal(parents?.length, 2, 'main ends with a merge commit (two parents)',
    parents?.length === 1 ? 'main has no merge commit: it was fast-forwarded. Ask merge to always make a merge commit.' : undefined)) return;
  t.equal(parents[0], ctx.at('main'), 'Its first parent is the old main');
  t.equal(parents[1], ctx.at('feature/cart'), 'Its second parent is the last commit of feature/cart');
  t.equal(await ctx.subject('main'), "Merge branch 'feature/cart'", 'It has Git’s default message');
  t.equal(await ctx.branch(), 'main', 'You are on main');
}
