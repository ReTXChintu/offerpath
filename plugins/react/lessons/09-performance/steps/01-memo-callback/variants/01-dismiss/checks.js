const NOTES = [
  { id: 1, text: 'Interview at 3pm' },
  { id: 2, text: 'Offer from Acme' },
  { id: 3, text: 'New job match' },
];

export default async function check(ctx, t) {
  const { default: Inbox } = await ctx.load();
  const { render, screen } = ctx.rtl;
  render(<Inbox notifications={NOTES} />);
  const items = () => ctx.renders().Item ?? 0;
  t.equal(items(), 3, 'Each item renders once at first', items() === 0 ? 'Item no longer calls countRender; keep that line.' : undefined);
  ctx.resetRenders();
  await ctx.user.click(screen.getByRole('button', { name: 'Refresh time' }));
  await ctx.user.click(screen.getByRole('button', { name: 'Refresh time' }));
  t.equal(items(), 0, 'Refresh time renders no items', `Items rendered ${items()} times for 2 refreshes. Memoize Item and give it a stable onDismiss.`);
  await ctx.user.click(screen.getByRole('button', { name: 'Dismiss Interview at 3pm' }));
  await ctx.user.click(screen.getByRole('button', { name: 'Dismiss New job match' }));
  const left = screen.getAllByRole('listitem').map((li) => li.textContent.replace(/\s*Dismiss.*$/, ''));
  t.equal(left, ['Offer from Acme'], 'Two dismisses in a row remove both', left.includes('Interview at 3pm') ? 'The first dismissed item came back: the stable handler filters an old items array. Use the updater form of the setter inside it.' : undefined);
}
