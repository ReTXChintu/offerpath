export default async function check(ctx, t) {
  const { JobList } = await ctx.load('JobList');
  const http = ctx.http();
  const view = await ctx.render(JobList);
  t.equal([http.all().length, view.text('p')], [1, 'Loading…'], 'It loads at the start and says so');
  await http.reply(http.open()[0], [{ id: 1, title: 'QA Engineer' }]);
  t.equal(view.texts('li'), ['QA Engineer'], 'Then it shows the jobs');
  await view.click('button');
  t.equal(view.text('p'), 'Loading…', 'Refresh shows Loading… again', 'After a click on Refresh the page still shows the old list, with no sign of loading.');
  const second = http.open()[0];
  t.ok(second, 'Refresh sends a request');
  if (!second) return;
  await http.fail(second, 503);
  t.equal(view.text('p'), 'Could not load the jobs', 'A failed request shows the message');
  await view.click('button');
  const third = http.open()[0];
  t.ok(third, 'After an error, Refresh still works', 'Refresh sent nothing: the error ended the whole stream.');
  if (!third) return;
  await http.reply(third, [{ id: 2, title: 'Tech Lead' }]);
  t.equal(view.texts('li'), ['Tech Lead'], 'And the jobs are back');
}
