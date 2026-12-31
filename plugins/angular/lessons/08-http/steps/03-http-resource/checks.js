export default async function check(ctx, t) {
  const { JobDetails } = await ctx.load('JobDetails');
  const http = ctx.http();
  const view = await ctx.render(JobDetails, { inputs: { jobId: null } });
  t.equal(http.urls(), [], 'Without a job there is no request', `A request went to ${http.urls()[0]}.`);
  t.equal(view.text(), 'Pick a job', 'It says Pick a job');
  await view.set('jobId', 1);
  t.equal([http.urls().at(-1), view.text()], ['/api/jobs/1', 'Loading…'], 'Choosing job 1 loads it and says so');
  const first = http.open().at(-1);
  await view.set('jobId', 2);
  const second = http.open().at(-1);
  t.equal(second?.request.url, '/api/jobs/2', 'Choosing job 2 loads that');
  t.ok(first?.cancelled, 'The request for job 1 is cancelled', 'The request for job 1 is still running: its answer could replace job 2.');
  if (!second) return;
  await http.reply(second, { id: 2, title: 'Tech Lead' });
  if (first && !first.cancelled) await http.reply(first, { id: 1, title: 'QA Engineer' });
  t.equal(view.text('h2'), 'Tech Lead', 'The page shows job 2');
  await view.set('jobId', 3);
  await http.fail(http.open().at(-1), 404);
  t.equal(view.text('p'), 'Not available', 'An error says Not available');
  const before = http.all().length;
  await view.click('button');
  t.equal([http.all().length - before, http.urls().at(-1)], [1, '/api/jobs/3'], 'Retry loads job 3 again');
  await http.reply(http.open().at(-1), { id: 3, title: 'Designer' });
  t.equal(view.text('h2'), 'Designer', 'And then shows it');
}
