export default async function check(ctx, t) {
  const tip = await ctx.rev('feature/search');
  if (!t.ok(tip, 'The branch feature/search exists', 'There is no branch feature/search. Check the name: feature, a slash, then search.')) return;
  t.equal(await ctx.subject('feature/search'), 'Add search endpoint', 'Its last commit is "Add search endpoint"');
  t.equal(await ctx.count('main..feature/search'), 1, 'feature/search is one commit ahead of main');
  t.equal(await ctx.show('feature/search', 'search.js'), 'export const search = (q) => [];\n', 'search.js has the one line');
  t.equal(await ctx.rev('main'), ctx.at('main'), 'main did not change',
    'main moved: the commit should be on feature/search only. Did you commit before switching?');
  t.equal(await ctx.branch(), 'main', 'You are back on main');
  t.ok(!ctx.exists('search.js'), 'search.js is not in the files of main');
}
