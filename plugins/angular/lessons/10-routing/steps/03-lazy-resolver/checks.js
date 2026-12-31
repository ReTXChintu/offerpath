export default async function check(ctx, t) {
  const loaded = () => ctx.logs().some((l) => l.includes('job-details.ts was loaded'));
  const { routes } = await ctx.load('routes');
  const http = ctx.http();
  const view = await ctx.app(routes, '/');
  t.equal(view.text('h1'), 'All jobs', 'The list opens');
  t.ok(!loaded(), 'The details’ file is not loaded with the list', 'job-details.ts was loaded with the first page. Is there still a normal import of it?');
  const opening = view.go('/jobs/7');
  await ctx.sleep(50);
  const request = http.open()[0];
  t.equal(request?.request.url, '/api/jobs/7', 'Opening a job asks for its data');
  if (!request) return;
  t.equal(view.text('h1'), 'All jobs', 'Until the data is there the old page stays');
  await http.reply(request, { id: 7, title: 'Tech Lead' });
  await opening;
  t.ok(loaded(), 'Its file is loaded by the visit');
  t.equal([view.url(), view.text('h1')], ['/jobs/7', 'Tech Lead'], 'The page opens with the job');
  const failing = view.go('/jobs/99');
  await ctx.sleep(50);
  if (http.open()[0]) await http.fail(http.open()[0], 404, 'Not Found');
  await failing;
  await ctx.settle();
  t.equal([view.url(), view.text('h1')], ['/not-found', 'Not found'], 'A job that can’t be loaded leads to /not-found', `The address is ${view.url()}, the page shows "${view.text('h1')}".`);
}
