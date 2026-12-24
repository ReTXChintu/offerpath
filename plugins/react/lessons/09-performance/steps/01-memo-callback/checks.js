const JOBS = [
  { id: 1, title: 'React Developer' },
  { id: 2, title: 'Node.js Engineer' },
  { id: 3, title: 'Data Analyst' },
];

export default async function check(ctx, t) {
  const { default: JobPicker } = await ctx.load();
  const { render, screen } = ctx.rtl;
  render(<JobPicker jobs={JOBS} />);
  const rows = () => ctx.renders().Row ?? 0;
  t.equal(rows(), 3, 'Each row renders once at first', rows() === 0 ? 'Row no longer calls countRender, so the checks can’t count. Keep that line.' : undefined);
  ctx.resetRenders();
  await ctx.user.type(screen.getByLabelText('Notes'), 'call back');
  const typed = rows();
  t.equal(typed, 0, 'Typing in the notes renders no rows', typed === 0 ? undefined : /memo\(/.test(ctx.code) ? `Rows rendered ${typed} times while typing 9 letters. Row is memoized, but one of its props is new on every render: the inline onPick arrow.` : `Rows rendered ${typed} times while typing 9 letters. Wrap Row in memo, and give it a stable onPick.`);
  ctx.resetRenders();
  await ctx.user.click(screen.getByRole('button', { name: 'Pick Node.js Engineer' }));
  t.ok(screen.queryByText('Picked: Node.js Engineer'), 'Picking still works');
  await ctx.user.click(screen.getByRole('button', { name: 'Pick Data Analyst' }));
  t.ok(screen.queryByText('Picked: Data Analyst'), 'Picking another job works too');
  t.equal(rows(), 0, 'Picking does not render the rows either');
}
