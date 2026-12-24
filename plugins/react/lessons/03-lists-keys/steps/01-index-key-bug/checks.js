export default async function check(ctx, t) {
  const { default: TodoList } = await ctx.load();
  const { render, screen } = ctx.rtl;
  render(<TodoList />);
  t.equal(screen.getAllByRole('listitem').length, 3, 'Three todos are shown');
  await ctx.user.type(screen.getByLabelText('Note for Buy milk'), 'from the corner shop');
  await ctx.user.type(screen.getByLabelText('Note for Pay rent'), 'before the 5th');
  await ctx.user.click(screen.getByRole('button', { name: 'Remove Buy milk' }));
  t.equal(screen.getAllByRole('listitem').length, 2, 'Remove takes one todo out');
  const dog = screen.queryByLabelText('Note for Walk the dog');
  t.equal(dog?.value, '', 'The note for "Buy milk" went away with it', `"Walk the dog" now shows the note ${JSON.stringify(dog?.value)}. The input stayed at position 0 because the key is the position. Use a key that belongs to the todo.`);
  t.equal(screen.queryByLabelText('Note for Pay rent')?.value, 'before the 5th', 'The note for "Pay rent" stays with "Pay rent"');
}
