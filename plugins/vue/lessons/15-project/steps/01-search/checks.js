const ORBIT = { id: 1, company: 'Orbit', role: 'Frontend Engineer' };
const LUMEN = { id: 2, company: 'Lumen', role: 'Tech Lead' };

export default async function check(ctx, t) {
  const { JobSearch } = await ctx.load('JobSearch');
  const clock = ctx.clock();
  const http = ctx.http();
  const view = await ctx.render(JobSearch);
  const page = () => [view.text('.status'), view.texts('li').length];
  t.equal(http.urls(), ['/api/jobs?q='], 'It starts with one search for the empty text');
  t.equal(page(), ['Searching…', 0], 'While it runs, the status says Searching…');
  if (!http.open()[0]) return;
  await http.reply(http.open()[0], [ORBIT, LUMEN]);
  t.equal([view.text('.status'), ...view.texts('li')], ['2 jobs', 'Orbit: Frontend Engineer', 'Lumen: Tech Lead'], 'Then it shows the jobs and their number');

  await view.type('input', 'o');
  await clock.tick(200);
  await view.type('input', 'or');
  await clock.tick(249);
  t.equal(http.all().length, 1, 'It waits while the typing goes on');
  await clock.tick(1);
  t.equal(http.urls().at(-1), '/api/jobs?q=or', '250 ms after the last key it searches for the newest text');
  t.equal(page(), ['Searching…', 0], 'The old results are gone while it searches', `Beside "${view.text('.status')}" there are ${view.texts('li').length} old results.`);
  await view.type('input', 'orbit');
  await clock.tick(250);
  const [, old, fresh] = http.all();
  t.ok(old?.cancelled, 'A newer search cancels the older one', 'The older request is still running.');
  if (!fresh) return t.fail('The newer search is sent', 'There is no third request.');
  await http.reply(fresh, [ORBIT]);
  await http.reply(old, [ORBIT, LUMEN]);
  t.equal([view.text('.status'), ...view.texts('li')], ['1 job', 'Orbit: Frontend Engineer'], 'The page shows the newest answer');

  const sent = http.all().length;
  await view.type('input', 'orbi');
  await clock.tick(100);
  await view.type('input', 'orbit');
  await clock.tick(1000);
  t.equal([http.all().length, view.text('.status')], [sent, '1 job'], 'The same text again sends nothing');

  await view.type('input', 'c++ & go');
  await clock.tick(250);
  t.equal(new URL(http.urls().at(-1), 'http://x').searchParams.get('q'), 'c++ & go', 'Special characters arrive as they were typed', `The address is ${http.urls().at(-1)}.`);
  await http.reply(http.open()[0], []);
  t.equal(page(), ['Nothing found', 0], 'No result says Nothing found');
  await view.type('input', 'lu');
  await clock.tick(250);
  await http.fail(http.open()[0], 500);
  t.equal(page(), ['The search failed', 0], 'A failed request says so');
  await view.type('input', 'lum');
  await clock.tick(250);
  const again = http.open()[0];
  t.ok(again, 'After a failure the next search is sent', 'The search box is dead after one failed request.');
  if (!again) return;
  await http.reply(again, [LUMEN]);
  t.equal(view.texts('li'), ['Lumen: Tech Lead'], 'And shows its results');
  await view.type('input', 'lume');
  await view.unmount();
  await clock.tick(1000);
  t.equal(http.urls().filter((u) => u.endsWith('=lume')), [], 'After the page is closed nothing is sent');
}
