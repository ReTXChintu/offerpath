export default async function check(ctx, t) {
  const { OfferForm } = await ctx.load('OfferForm');
  const clock = ctx.clock();
  const http = ctx.http();
  const view = await ctx.render(OfferForm);
  await view.type('.min', '30');
  t.ok(view.el('.range'), 'A minimum of 30 and a maximum of 20 is refused', 'There is no "range" error on the form.');
  await view.type('.max', '40');
  t.ok(!view.el('.range'), 'With a maximum of 40 it is fine again', 'The error stays, although 30 is below 40.');
  await view.type('.min', '40');
  t.ok(!view.el('.range'), 'The same number twice is a range too', '40 to 40 was refused.');

  await view.type('.email', 'ravi@');
  await clock.tick(1000);
  t.equal(http.all().length, 0, 'An incomplete address is not asked about');
  for (const text of ['ravi@x.i', 'ravi@x.in', 'ravi@x.info']) {
    await view.type('.email', text);
    await clock.tick(100);
  }
  t.equal(http.all().length, 0, 'No request while the address is typed', `${http.all().length} requests went out while the address was typed.`);
  await clock.tick(300);
  t.equal(http.urls(), ['/api/taken?email=ravi@x.info'], '400 ms after the last key it asks once, for the newest address');
  if (!http.open().length) return;
  t.ok(view.text('button').includes('checking') && view.el('button').disabled, 'The form waits for the answer');
  await http.reply(http.open()[0], true);
  t.ok(view.el('.taken') && view.el('button').disabled, 'A taken address is refused', 'The server said true (taken), and the form accepts the address.');
  await view.type('.email', 'asha@x.in');
  await clock.tick(400);
  await http.reply(http.open()[0], false);
  t.ok(!view.el('.taken') && !view.el('button').disabled, 'A free one is accepted', 'The server said false (free), and the form can’t be sent.');
  await view.type('.email', 'meera@x.in');
  await clock.tick(400);
  await http.fail(http.open()[0], 500);
  t.ok(!view.el('button').disabled, 'If the request fails, the address passes', 'The failed request blocks the form.');
}
