export default async function check(ctx, t) {
  const { default: JobCard } = await ctx.load();
  if (typeof JobCard !== 'function') return t.fail('JobCard is the default export', 'Export the component with export default.');
  const { render, screen } = ctx.rtl;
  const one = render(
    <JobCard title="Frontend Developer" company="Acme" salary="₹18 LPA">
      <button>Apply</button>
    </JobCard>,
  );
  const h3 = one.container.querySelector('h3');
  t.equal(h3?.textContent, 'Frontend Developer', 'The title is in the h3', h3 ? undefined : 'There is no h3. Put the title in an h3.');
  t.ok(screen.queryByText('Acme'), 'The company is shown', 'The text "Acme" is not on the screen. Render the company prop in a p.');
  t.ok(screen.queryByText('Salary: ₹18 LPA'), 'The salary is shown', 'Expected the text "Salary: ₹18 LPA".');
  t.ok(screen.queryByRole('button', { name: 'Apply' }), 'The children are rendered', 'The Apply button passed as children is missing. Render the children prop.');
  one.unmount();
  render(<JobCard title="Backend Developer" company="Globex" />);
  t.ok(screen.queryByText('Salary: not listed'), 'No salary shows "Salary: not listed"', 'Without a salary prop, show "Salary: not listed".');
  ctx.show('What your JobCard rendered:');
}
