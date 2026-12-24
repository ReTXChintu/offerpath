const JOBS = [
  { id: 1, title: 'React Developer' },
  { id: 2, title: 'Node.js Engineer' },
  { id: 3, title: 'Senior React Native Developer' },
  { id: 4, title: 'Data Analyst' },
];

export default async function check(ctx, t) {
  const { default: JobSearch } = await ctx.load();
  const { render, screen } = ctx.rtl;
  render(<JobSearch jobs={JOBS} />);
  const titles = () => screen.queryAllByRole('listitem').map((li) => li.textContent);
  t.equal(titles().length, 4, 'All four jobs show at first');
  t.ok(screen.queryByText('4 jobs'), 'It says "4 jobs"');
  await ctx.user.type(screen.getByLabelText('Search jobs'), 'react');
  t.equal(titles(), ['React Developer', 'Senior React Native Developer'], 'Typing "react" filters the list', titles().length === 4 ? 'The list did not change: the query still lives only inside SearchBox. Lift it into JobSearch.' : undefined);
  t.ok(screen.queryByText('2 jobs'), 'The count follows the filter');
  await ctx.user.clear(screen.getByLabelText('Search jobs'));
  await ctx.user.type(screen.getByLabelText('Search jobs'), 'NODE');
  t.equal(titles(), ['Node.js Engineer'], 'Case does not matter');
  t.ok(/function SearchBox/.test(ctx.code) && /function JobList/.test(ctx.code), 'SearchBox and JobList are still separate components', 'Keep the two child components; move only the state.');
}
