export default async function check(ctx, t) {
  const { SentList, stats } = await ctx.load('SentList', 'stats');
  const view = await ctx.render(SentList);
  t.equal(view.texts('li'), ['Orbit: today', 'Gravity: yesterday', 'Lumen: 5 days ago'], 'The three texts are right');
  stats.calls = 0;
  await view.type('input', 'call Lumen');
  t.equal(view.text('p'), 'call Lumen', 'The note is shown');
  t.equal(stats.calls, 0, 'Typing a note calculates nothing', `Typing one note calculated ${stats.calls} ages again.`);
  view.component.applications.update((list) => [...list, { company: 'Helix', sent: '2026-12-29' }]);
  await ctx.settle();
  t.equal([view.texts('li').at(-1), stats.calls], ['Helix: 2 days ago', 1], 'A new row calculates only its own');
}
