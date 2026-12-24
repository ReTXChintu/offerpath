export default async function check(ctx, t) {
  const { default: OrderStats } = await ctx.load();
  const { render, screen } = ctx.rtl;
  const orders = [{ amount: 120 }, { amount: 480 }, { amount: 60 }];
  const view = render(<OrderStats orders={orders} />);
  t.ok(screen.queryByText('Total: 660') && screen.queryByText('Biggest: 480'), 'It shows the total and the biggest order');
  const runs = () => ctx.renders().summarize ?? 0;
  const before = runs();
  const toggle = screen.getByRole('button', { name: 'Toggle theme' });
  await ctx.user.click(toggle);
  await ctx.user.click(toggle);
  await ctx.user.click(toggle);
  t.equal(runs() - before, 0, 'Toggling the theme does not run summarize', `summarize ran ${runs() - before} more times for 3 theme toggles. Remember its result with useMemo, depending on orders.`);
  view.rerender(<OrderStats orders={orders} />);
  t.equal(runs() - before, 0, 'The same orders array does not run it again');
  view.rerender(<OrderStats orders={[...orders, { amount: 900 }]} />);
  t.equal(runs() - before, 1, 'New orders run it once');
  t.ok(screen.queryByText('Total: 1560') && screen.queryByText('Biggest: 900'), 'The numbers follow the new orders', 'The summary did not update for the new orders: list orders as the dependency.');
}
