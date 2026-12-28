export default async function check(ctx, t) {
  const B = 'release/2.4';
  t.ok(ctx.state() !== 'cherry-pick', 'No cherry-pick is in progress');
  const added = await ctx.subjects(`${ctx.at(B)}..${B}`);
  t.equal(added, ['Fix crash on empty cart', 'Bump version to 2.4.1'], 'release/2.4: "Bump version to 2.4.1", then "Fix crash on empty cart"',
    added.includes('Add gift cards') ? '"Add gift cards" came along: cherry-pick only the fix, don\'t merge main.' : added.length === 1 && added[0] === 'Fix crash on empty cart' ? 'The bump commit is still missing. Find it in git reflog and reset back to it before the cherry-pick.' : undefined);
  t.equal(await ctx.show(B, 'VERSION'), '2.4.1\n', 'VERSION says 2.4.1');
  t.ok((await ctx.show(B, 'cart.js'))?.includes('?? []'), 'The crash fix is in cart.js', 'cart.js on release/2.4 does not have the fix from main yet.');
  t.ok(!(await ctx.files(B)).includes('gift-card.js'), 'Gift cards did not come along');
  t.ok((await ctx.body(B))?.includes('(cherry picked from commit'), 'The fix records where it came from (-x)',
    'Cherry-pick with -x, so the message says which commit it copied.');
  t.equal(await ctx.branch(), B, 'You are on release/2.4');
  t.ok(await ctx.clean(), 'The working tree is clean');
}
