const items = (screen) => screen.queryAllByRole('listitem').map((li) => li.firstChild?.textContent?.trim());

export default async function check(ctx, t) {
  const { default: SkillList } = await ctx.load();
  const { render, screen } = ctx.rtl;
  render(<SkillList />);
  t.equal(items(screen), ['React', 'Node.js'], 'It starts with React and Node.js');
  await ctx.user.type(screen.getByLabelText('New skill'), 'GraphQL');
  await ctx.user.click(screen.getByRole('button', { name: 'Add' }));
  t.equal(items(screen), ['React', 'Node.js', 'GraphQL'], 'Add shows the new skill at the end', 'The list did not change on screen. A changed-in-place array is the same reference, so React skips the render. Set a new array.');
  t.equal(screen.getByLabelText('New skill').value, '', 'The input is cleared after Add');
  await ctx.user.click(screen.getByRole('button', { name: 'Remove React' }));
  t.equal(items(screen), ['Node.js', 'GraphQL'], 'Remove takes the skill out', 'The removed skill is still on screen. Filter it out into a new array.');
  await ctx.user.type(screen.getByLabelText('New skill'), 'Node.js');
  await ctx.user.click(screen.getByRole('button', { name: 'Add' }));
  await ctx.user.click(screen.getByRole('button', { name: 'Add' }));
  t.equal(items(screen), ['Node.js', 'GraphQL'], 'Repeated or empty skills are not added');
}
