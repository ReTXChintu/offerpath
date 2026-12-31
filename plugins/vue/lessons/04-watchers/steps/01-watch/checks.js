export default async function check(ctx, t) {
  const { JobDetails } = await ctx.load('JobDetails');
  const http = ctx.http();
  const view = await ctx.render(JobDetails, { props: { id: 1 } });
  t.equal(http.urls(), ['/api/jobs/1'], 'It loads the job at the start, once');
  t.equal(view.text('p'), 'Loading…', 'It says Loading…');
  if (!http.open()[0]) return;
  await http.reply(http.open()[0], { title: 'Vue Developer' });
  t.equal(view.text('p'), 'Vue Developer', 'Then it shows the title');
  await view.set({ id: 2 });
  t.equal(http.urls().at(-1), '/api/jobs/2', 'A new id is loaded', 'The id is 2 now, and nothing was requested.');
  if (http.all().length < 2) return;
  t.equal(view.text('p'), 'Loading…', 'The old title is gone while it loads');
  await view.set({ id: 3 });
  const [, second, third] = http.all();
  if (!third) return t.fail('Every new id is loaded', 'The id is 3 now, and nothing was requested.');
  t.ok(second.cancelled, 'The request for the old id is cancelled', 'The request for job 2 is still running, although nobody wants its answer.');
  await http.reply(third, { title: 'Tech Lead' });
  await http.reply(second, { title: 'React Developer' });
  t.equal(view.text('p'), 'Tech Lead', 'A late old answer is never shown');
  await view.set({ id: 7 });
  await http.fail(http.open()[0], 500);
  t.equal(view.text('p'), 'Could not load job 7', 'A failed request says so');
  await view.set({ id: 1 });
  await http.reply(http.open()[0], { title: 'Vue Developer' });
  t.equal(view.text('p'), 'Vue Developer', 'And the next id works again');
}
