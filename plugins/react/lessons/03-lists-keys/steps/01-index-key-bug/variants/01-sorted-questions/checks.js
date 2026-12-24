export default async function check(ctx, t) {
  const { default: QuestionList } = await ctx.load();
  const { render, screen } = ctx.rtl;
  render(<QuestionList />);
  await ctx.user.click(screen.getByLabelText('Done What is a closure?'));
  await ctx.user.click(screen.getByRole('button', { name: 'Newest first' }));
  const order = screen.getAllByRole('listitem').map((li) => li.textContent.replace('Done ', '').trim());
  t.equal(order, ['Why keys in lists?', 'Explain the event loop', 'What is a closure?'], 'Newest first reverses the list');
  t.ok(screen.getByLabelText('Done What is a closure?').checked, 'The tick stays on "What is a closure?"', 'The tick stayed at the first position. The key is the position; use a key that belongs to the question.');
  t.ok(!screen.getByLabelText('Done Why keys in lists?').checked, '"Why keys in lists?" is not ticked');
}
