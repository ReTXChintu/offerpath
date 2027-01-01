const LIST = [
  { id: 1, company: 'Orbit', status: 'applied' },
  { id: 2, company: 'Lumen', status: 'applied' },
  { id: 3, company: 'Nimbus', status: 'interview' },
];

export default async function check(ctx, t) {
  const { Board, useBoard } = await ctx.load('Board', 'useBoard');
  const http = ctx.http();
  const view = await ctx.render(Board, { plugins: [ctx.pinia()] });
  const rows = () => view.texts('li span');
  const button = (row) => view.all('li')[row]?.querySelector('button');
  t.equal(http.urls(), ['/api/applications'], 'The board loads the applications at the start');
  if (!http.open()[0]) return;
  await http.reply(http.open()[0], LIST);
  t.equal(rows(), ['Orbit: applied', 'Lumen: applied', 'Nimbus: interview'], 'One row per application');
  t.equal(view.text('.counts'), 'applied 2, interview 1, offer 0', 'The counts are right');

  view.resetRenders();
  await view.click(button(0));
  t.equal(rows()[0], 'Orbit: interview', 'A move shows at once', 'The page waits for the server.');
  t.equal(view.renders().JobRow, 1, 'Only its own row is rendered again', `Moving one application rendered ${view.renders().JobRow ?? 0} rows.`);
  const first = http.open()[0];
  t.equal([first?.method, first?.url, first?.body], ['PATCH', '/api/applications/1', { status: 'interview' }], 'The server is told');
  t.equal(view.text('.counts'), 'applied 1, interview 2, offer 0', 'The counts follow');
  await view.click(button(1));
  const second = http.open()[1];
  if (!first || !second) return t.fail('Each move sends its own request', 'There is no second request.');
  await http.reply(second, {});
  await http.fail(first, 500);
  t.equal(rows(), ['Orbit: applied', 'Lumen: interview', 'Nimbus: interview'], 'A refused move goes back, and only that one', `After Orbit's move was refused, the page shows: ${rows().join(', ')}.`);
  t.equal(view.text('.error'), 'Could not move Orbit', 'The page says what was undone');
  t.equal(view.text('.counts'), 'applied 1, interview 2, offer 0', 'The counts go back too');

  await view.click(button(2));
  t.ok(!view.text('.error'), 'The next move clears the message');
  t.equal([rows()[2], Boolean(button(2))], ['Nimbus: offer', false], 'An offer has no button');
  await http.drop(http.open()[0]);
  t.equal([rows()[2], view.text('.error')], ['Nimbus: interview', 'Could not move Nimbus'], 'A lost connection undoes the move as well');
  void useBoard().move(2, 'offer');
  await ctx.settle();
  t.equal(rows()[1], 'Lumen: offer', 'The store’s move can be called from anywhere');
}
