export default async function check(ctx, t) {
  const { JobPages } = await ctx.load('JobPages');
  const view = await ctx.render(JobPages);
  t.equal(view.text('p'), 'Page 1: Angular Developer, React Developer', 'It starts on page 1');
  await view.click('button');
  t.equal(view.text('p'), 'Page 2: Vue Developer, QA Engineer', 'Next shows page 2');
  view.component.jobs.update((jobs) => [...jobs, 'Tech Lead']);
  await ctx.settle();
  t.equal(view.component.page(), 2, 'A new job leaves you on your page', 'The page went back to 1, although nobody searched.');
  view.component.query.set('engineer');
  const page = view.component.page();
  t.equal(page, 1, 'Right after a new search the page is 1', `The search changed, and in the same moment page() is still ${page}.`);
  await ctx.settle();
  t.equal(view.text('p'), 'Page 1: QA Engineer', 'The page shows the first results');
}
