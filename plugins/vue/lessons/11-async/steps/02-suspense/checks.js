export default async function check(ctx, t) {
  const { Overview } = await ctx.load('Overview');
  const http = ctx.http();
  const view = await ctx.render(Overview);
  const seen = () => ['.loading', '.failed', 'h2', 'ul'].filter((s) => view.el(s));
  const request = (part) => http.open().find((r) => r.url === `/api/${part}`);
  const jobs = [{ id: 1, title: 'Vue Developer' }];
  t.equal(http.urls().sort(), ['/api/company', '/api/jobs'], 'Both panels load at the same time');
  t.equal([seen(), view.text('.loading')], [['.loading'], 'Loading…'], 'One Loading… for both', `On the page: ${JSON.stringify(view.text())}.`);
  await http.reply(request('company'), { name: 'Orbit' });
  t.equal(seen(), ['.loading'], 'With one panel ready it still waits');
  await http.reply(request('jobs'), jobs);
  t.equal([seen(), view.text('h2'), view.texts('li')], [['h2', 'ul'], 'Orbit', ['Vue Developer']], 'Then both are shown together');
  await view.unmount();

  const second = await ctx.render(Overview);
  const there = () => ['.loading', '.failed', 'h2', 'ul'].filter((s) => second.el(s));
  await http.reply(request('company'), { name: 'Orbit' });
  await http.fail(request('jobs'), 500);
  t.equal([there(), second.text('.failed')], [['.failed'], 'Something went wrong'], 'If one fails, the message is shown instead', `On the page: ${JSON.stringify(second.text())}.`);
  const passedOn = ctx.errors();
  t.ok(!passedOn.length, 'And the error ends there', 'The error went on to the app: onErrorCaptured has to say that it is dealt with.');
  const before = http.all().length;
  if (!second.el('button')) return t.fail('There is a button Try again', 'No button is on the page.');
  await second.click('button');
  t.equal([there(), http.all().length - before], [['.loading'], 2], 'Try again loads both again');
  await http.reply(request('company'), { name: 'Orbit' });
  await http.reply(request('jobs'), jobs);
  t.equal(there(), ['h2', 'ul'], 'And this time they are shown');
}
