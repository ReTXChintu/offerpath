export default async function check(ctx, t) {
  const { JobTable } = await ctx.load('JobTable');
  const view = await ctx.render(JobTable);
  const rendered = async (fn) => {
    view.resetRenders();
    await fn();
    return view.renders().JobRow ?? 0;
  };
  const selected = () => view.texts('li.selected');
  t.equal([view.all('li').length, selected(), view.renders().JobRow], [50, ['JOB 1'], 50], '50 rows, the first one selected');
  const picking = await rendered(() => view.click(view.all('li')[9]));
  t.equal(selected(), ['JOB 10'], 'A click selects another row');
  t.equal(picking, 2, 'Only the two rows that change are rendered', `Selecting one row rendered ${picking} rows.`);
  const typing = await rendered(() => view.type('input', 'call them'));
  t.equal(view.text('p'), 'call them', 'The note is shown');
  t.equal(typing, 0, 'Typing a note renders no row', `Typing a note rendered ${typing} rows.`);
}
