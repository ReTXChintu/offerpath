export default async function check(ctx, t) {
  t.ok(ctx.state() !== 'rebase', 'No rebase is in progress');
  const subjects = await ctx.subjects('main..feature/login');
  t.equal(subjects, ['Add remember me', 'Add password reset', 'Add login form'], 'feature/login has the same three commits',
    subjects.some((s) => s.startsWith('fixup!')) ? 'There is still a "fixup!" commit: run the rebase with the autosquash option onto main.' : undefined);
  t.equal(await ctx.show('feature/login~2', 'login.html'), '<form id="login" method="post"></form>\n',
    '"Add login form" itself has method="post"',
    'The fix should be inside "Add login form", the oldest commit of the branch.');
  t.equal(await ctx.rev('main'), ctx.at('main'), 'main did not change');
  t.ok(await ctx.clean(), 'Nothing is left uncommitted');
}
