export default async function check(ctx, t) {
  if (!t.ok(ctx.state() !== 'rebase', 'The rebase is finished',
    'The rebase is still in progress. After git add, run git rebase --continue (not git commit).')) return;
  t.equal(await ctx.rev('main'), ctx.at('main'), 'main did not change');
  t.equal(await ctx.out('merge-base', 'feature/docs', 'main'), ctx.at('main'), 'feature/docs starts at the latest main commit');
  t.equal(await ctx.subjects('main..feature/docs'), ['Add FAQ page', 'Say which Node release to use'],
    'Both feature commits are there, in order, with their messages');
  const text = await ctx.show('feature/docs', 'docs/setup.md');
  t.ok(!/^(<{7}|={7}|>{7})/m.test(text ?? ''), 'No conflict markers were committed');
  t.equal(text, '# Setup\nInstall Node 22 (LTS).\nRun npm install.\n', 'docs/setup.md has the resolved text');
}
