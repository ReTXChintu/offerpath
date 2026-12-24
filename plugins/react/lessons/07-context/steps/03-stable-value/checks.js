export default async function check(ctx, t) {
  const { default: Shop } = await ctx.load();
  const { render, screen } = ctx.rtl;
  render(<Shop />);
  const badge = () => ctx.renders().CartBadge ?? 0;
  t.ok(badge() >= 1, 'CartBadge reports its renders', 'CartBadge must keep its countRender call, so the checks can count.');
  ctx.resetRenders();
  const theme = screen.getByRole('button', { name: /^Theme/ });
  await ctx.user.click(theme);
  await ctx.user.click(theme);
  await ctx.user.click(theme);
  t.equal(badge(), 0, 'Toggling the theme does not render CartBadge', `CartBadge rendered ${badge()} times for 3 theme clicks. The context value is a new object every time Shop renders; memoize it.`);
  await ctx.user.click(screen.getByRole('button', { name: 'Add book' }));
  await ctx.user.click(screen.getByRole('button', { name: 'Add book' }));
  t.ok(screen.queryByText('Cart: 2'), 'Add book still works (Cart: 2)', 'After two clicks on Add book the badge should say "Cart: 2". If it says 1, add reads an old items array: use the updater form of the setter.');
  t.equal(badge(), 2, 'CartBadge renders once per real cart change');
}
