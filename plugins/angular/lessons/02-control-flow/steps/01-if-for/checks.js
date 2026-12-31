export default async function check(ctx, t) {
  const { Applications } = await ctx.load('Applications');
  const view = await ctx.render(Applications, { inputs: { loading: true } });
  t.equal(view.text('p'), 'Loading…', 'While loading it says Loading…');
  t.ok(!view.el('ul'), 'While loading there is no list', 'The <ul> is on the page while it is loading.');
  await view.set('applications', [
    { id: 11, company: 'Orbit', status: 'applied' },
    { id: 12, company: 'Gravity', status: 'interview' },
  ]);
  await view.set('loading', false);
  t.ok(!view.el('p'), 'After loading the message is gone', 'Loading… is still on the page.');
  t.equal(view.texts('ul > li'), ['1. Orbit: applied', '2. Gravity: interview'], 'One line per application');
  await view.set('applications', []);
  t.equal(view.texts('ul > li'), ['No applications yet'], 'An empty list says so');
}
