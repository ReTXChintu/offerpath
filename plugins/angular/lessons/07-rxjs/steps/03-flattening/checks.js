export default async function check(ctx, t) {
  const { Board } = await ctx.load('Board');
  const http = ctx.http();
  const view = await ctx.render(Board);
  const posts = () => http.all().filter((r) => r.request.method === 'POST');
  const puts = () => http.all().filter((r) => r.request.method === 'PUT');

  await view.click('.send');
  await view.click('.send');
  await view.click('.send');
  t.equal(posts().length, 1, 'Three quick clicks send one application', `Three quick clicks sent ${posts().length} requests.`);
  t.ok(!posts()[0]?.cancelled, 'The first one is not cancelled', 'The first request was cancelled. The server may have saved it all the same.');
  if (posts()[0] && !posts()[0].cancelled) await http.reply(posts()[0], {});
  await view.click('.send');
  t.equal(posts().filter((r) => !r.cancelled).length, 2, 'After the answer the button works again');

  for (const c of ['.screen', '.interview', '.offer']) await view.click(c);
  t.equal(puts().map((r) => r.request.body.column), ['screening'], 'The moves wait for each other', `These saves run at the same time: ${puts().filter((r) => !r.cancelled).map((r) => r.request.body.column).join(', ')}.`);
  const saved = [];
  for (let i = 0; i < 3; i++) {
    const next = puts().find((r) => !r.cancelled && !saved.includes(r.request.body.column));
    if (!next) break;
    saved.push(next.request.body.column);
    await http.reply(next, next.request.body.column);
  }
  t.equal(saved, ['screening', 'interview', 'offer'], 'Every move is saved, in order', `Only these moves were saved: ${saved.join(', ')}.`);
  t.ok(view.text('p').endsWith('Column: offer'), 'The page ends with the last column', `The page says "${view.text('p')}".`);
}
