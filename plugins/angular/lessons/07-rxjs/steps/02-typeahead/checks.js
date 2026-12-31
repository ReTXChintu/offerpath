export default async function check(ctx, t) {
  const { JobSearch } = await ctx.load('JobSearch');
  const clock = ctx.clock();
  const http = ctx.http();
  const view = await ctx.render(JobSearch);
  await view.type('input', 'a');
  await clock.tick(200);
  await view.type('input', 'an');
  await clock.tick(299);
  t.equal(http.urls(), [], 'No request while the typing goes on');
  await clock.tick(1);
  t.equal(http.urls(), ['/api/jobs?q=an'], '300 ms after the last key: one request, for the newest text');
  await view.type('input', 'ang');
  await clock.tick(100);
  await view.type('input', 'an');
  await clock.tick(400);
  t.equal(http.all().length, 1, 'A letter typed and removed again sends nothing new', `${http.all().length} requests were sent, for ${http.urls().join(' and ')}.`);
  await view.type('input', 'angular');
  await clock.tick(300);
  const [first, second] = http.all();
  t.equal(second?.request.urlWithParams, '/api/jobs?q=angular', 'The next search is sent');
  if (!second) return;
  t.ok(first.cancelled, 'It cancels the one that was still running', 'The request for "an" is still running, and its answer could come last.');
  await http.reply(second, [{ id: 2, title: 'Angular Developer' }]);
  if (!first.cancelled) await http.reply(first, [{ id: 1, title: 'Analyst' }]);
  t.equal(view.texts('li'), ['Angular Developer'], 'The page shows the answer to the newest search', `The page shows ${view.texts('li').join(', ') || 'nothing'}.`);
}
