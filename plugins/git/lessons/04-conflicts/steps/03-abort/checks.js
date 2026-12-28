export default async function check(ctx, t) {
  t.ok(ctx.state() !== 'merge', 'No merge is in progress', 'The merge of feature/theme is still in progress: cancel it first.');
  t.ok(!(await ctx.isAncestor('feature/theme', 'main')), 'feature/theme is not merged',
    'feature/theme ended up in main. Cancel that merge instead of finishing it.');
  t.ok(await ctx.isAncestor('feature/theme-v2', 'main'), 'feature/theme-v2 is merged into main',
    'Merge feature/theme-v2 after cancelling the first merge.');
  t.equal(ctx.read('theme.css'), '--primary: #0f766e;\n', 'theme.css is main’s own version, with no markers');
  t.ok(await ctx.clean(), 'The working tree is clean', `git status shows: ${(await ctx.status()).join(', ')}`);
}
