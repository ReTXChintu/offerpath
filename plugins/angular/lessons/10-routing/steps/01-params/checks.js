export default async function check(ctx, t) {
  const { routes } = await ctx.load('routes');
  const view = await ctx.app(routes, '/jobs/0');
  t.equal(view.text('h1'), 'Angular Developer', '/jobs/0 shows the first job');
  await view.click('a');
  t.equal(view.url(), '/jobs/1', 'Next job goes to /jobs/1');
  t.equal(view.text('h1'), 'QA Engineer', 'The page shows the second job', `The address is ${view.url()}, and the page still shows "${view.text('h1')}".`);
  await view.click('a');
  t.equal([view.url(), view.text('h1')], ['/jobs/2', 'Tech Lead'], 'And once more');
  await view.go('/jobs/0');
  t.equal(view.text('h1'), 'Angular Developer', 'An address typed by hand works too');
}
