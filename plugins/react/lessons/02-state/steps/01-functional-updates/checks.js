const countText = (screen) => screen.queryByText(/^Count: /)?.textContent ?? '(no "Count: N" text)';

export default async function check(ctx, t) {
  const { default: Counter } = await ctx.load();
  const { render, screen } = ctx.rtl;
  render(<Counter />);
  t.equal(countText(screen), 'Count: 0', 'It starts at 0');
  const button = (name) => screen.getByRole('button', { name });
  await ctx.user.click(button('+3'));
  t.equal(countText(screen), 'Count: 3', '+3 adds three', countText(screen) === 'Count: 1' ? 'One click on +3 gave 1: all three updates read the same old count. Use an updater function.' : undefined);
  await ctx.user.click(button('+1'));
  t.equal(countText(screen), 'Count: 4', '+1 still adds one');
  await ctx.user.click(button('+3'));
  t.equal(countText(screen), 'Count: 7', '+3 again gives 7');
  await ctx.user.click(button('Reset'));
  t.equal(countText(screen), 'Count: 0', 'Reset goes back to 0');
}
