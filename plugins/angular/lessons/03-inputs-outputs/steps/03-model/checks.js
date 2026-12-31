export default async function check(ctx, t) {
  const { JobsPage } = await ctx.load('JobsPage');
  const view = await ctx.render(JobsPage);
  await view.type('app-search-box input', 'react');
  t.equal(view.text('p'), 'Searching for: react', 'What you type reaches the parent');
  await view.click('button.angular');
  t.equal(view.el('app-search-box input').value, 'angular', 'What the parent sets reaches the field');
  await view.click('app-search-box button');
  t.equal([view.el('app-search-box input').value, view.component.q()], ['', ''], 'Clear empties the field and the parent’s signal');
}
