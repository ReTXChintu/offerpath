const LIST = [
  { id: 1, company: 'Orbit' },
  { id: 2, company: 'Lumen' },
];

export default async function check(ctx, t) {
  const { Header, ApplicationList, useApplications } = await ctx.load('Header', 'ApplicationList', 'useApplications');
  const http = ctx.http();
  const show = (pinia) =>
    ctx.host('<Header /><main><ApplicationList /></main>', { components: { Header, ApplicationList }, plugins: [pinia] });
  const view = await show(ctx.pinia());
  t.equal(http.urls(), ['/api/applications'], 'Two components ask, one request is sent', `${http.all().length} requests were sent.`);
  t.equal(view.text('main'), 'Loading…', 'The list says Loading…');
  for (const r of http.open()) await http.reply(r, LIST);
  t.equal(view.texts('li'), ['Orbit', 'Lumen'], 'Then it shows the applications');
  t.equal(view.text('header'), '2 applications', 'The header follows the store');

  const sent = http.all().length;
  const again = await show(ctx.pinia());
  const store = useApplications();
  await http.fail(http.open()[0], 500);
  t.equal([again.text('main'), store.loading], ['Could not load', false], 'A failure says so, and the loading ends');
  void store.load();
  await ctx.settle();
  t.equal(http.all().length, sent + 2, 'After a failure load() tries again', 'load() sent no new request: is the old promise still remembered?');
  if (!http.open()[0]) return;
  t.equal(again.text('main'), 'Loading…', 'And says Loading… again');
  await http.reply(http.open()[0], LIST.slice(0, 1));
  t.equal([again.text('header'), again.texts('li')], ['1 applications', ['Orbit']], 'Both show the new answer');
  void store.load();
  await ctx.settle();
  await http.drop(http.open()[0]);
  t.equal(again.text('main'), 'Could not load', 'A lost connection is a failure too');
}
