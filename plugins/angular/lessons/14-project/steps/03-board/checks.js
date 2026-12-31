export default async function check(ctx, t) {
  const { Board } = await ctx.load('Board', 'ApplicationRow', 'ApplicationsStore');
  const http = ctx.http();
  const view = await ctx.render(Board);
  t.equal(http.urls(), ['/api/applications'], 'The board loads the applications once at the start');
  if (!http.open()[0]) return;
  await http.reply(http.open()[0], [
    { id: 1, company: 'Orbit', status: 'applied' },
    { id: 2, company: 'Gravity', status: 'applied' },
    { id: 3, company: 'Lumen', status: 'interview' },
    { id: 4, company: 'Helix', status: 'offer' },
  ]);
  const rows = () => view.texts('app-application-row span');
  const button = (company) =>
    view.all('app-application-row').find((r) => r.textContent.includes(company))?.querySelector('button');
  t.equal(rows(), ['Orbit: applied', 'Gravity: applied', 'Lumen: interview', 'Helix: offer'], 'One row for each application');
  t.equal(view.text('.counts'), 'applied 2, interview 1, offer 1', 'The counts are right');
  t.ok(!button('Helix') && button('Orbit'), 'An offer has no button, the others do');
  if (!button('Orbit') || !button('Gravity')) return;

  view.resetChecks();
  await view.click(button('Orbit'));
  const { ApplicationRow: checked = 0 } = view.checks();
  t.equal([rows()[0], view.text('.counts')], ['Orbit: interview', 'applied 1, interview 2, offer 1'], 'A move shows at once, in the row and in the counts');
  t.ok(checked === 1, 'Only the moved row is checked again', `${checked} of the 4 rows were checked.`);
  const orbit = http.open()[0];
  t.equal([orbit?.request.method, orbit?.request.url, orbit?.request.body], ['PATCH', '/api/applications/1', { status: 'interview' }], 'The server is told');
  await view.click(button('Gravity'));
  const gravity = http.open().find((r) => r !== orbit);
  t.equal(gravity?.request.url, '/api/applications/2', 'A second move goes out while the first is on its way');
  if (!orbit || !gravity) return;
  await http.reply(gravity, {});
  await http.fail(orbit, 409, 'Conflict');
  t.equal(rows().slice(0, 2), ['Orbit: applied', 'Gravity: interview'], 'The refused move is taken back, and only that one', `After Orbit's move was refused the rows say ${rows().slice(0, 2).join(' and ')}.`);
  t.equal(view.text('.error'), 'Could not move Orbit', 'The user is told');
  t.equal(view.text('.counts'), 'applied 1, interview 2, offer 1', 'The counts follow');
  await view.click(button('Orbit'));
  t.ok(!view.el('.error') || !view.text('.error'), 'The next move clears the message', 'The old message is still there.');
  if (http.open()[0]) await http.reply(http.open()[0], {});
  t.equal(rows()[0], 'Orbit: interview', 'And this time it stays');
}
