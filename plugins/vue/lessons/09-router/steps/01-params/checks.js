export default async function check(ctx, t) {
  const { createAppRouter } = await ctx.load('createAppRouter');
  const view = await ctx.app(createAppRouter(ctx.router.createMemoryHistory()), '/jobs/1');
  const page = () => [view.url(), view.text('h1')];
  t.equal(page(), ['/jobs/1', 'Vue Developer'], 'The first job opens');
  await view.click('a');
  t.equal(page(), ['/jobs/2', 'React Developer'], 'Next job shows the second job', `The address is ${view.url()}, and the page still shows "${view.text('h1')}".`);
  await view.click('a');
  t.equal(page(), ['/jobs/3', 'Tech Lead'], 'And then the third', `The address is ${view.url()}, the page shows "${view.text('h1')}".`);
  t.ok(!view.el('a'), 'On the last job there is no next one');
  await view.go('/jobs/1');
  t.equal([view.text('h1'), view.el('a')?.getAttribute('href')], ['Vue Developer', '/jobs/2'], 'Going back works too');
  await view.go('/jobs/99');
  t.equal(view.text('h1'), 'No such job', 'An unknown job says so');
}
