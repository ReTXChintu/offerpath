export default async function check(ctx, t) {
  const { Tabs } = await ctx.load('Tabs');
  const http = ctx.http();
  const clock = ctx.clock();
  const view = await ctx.render(Tabs);
  const asked = async (fn) => {
    const before = http.all().length;
    await fn();
    return http.all().length - before;
  };
  await view.type('input', 'vue pune');
  t.equal(await asked(() => view.click('.news')), 1, 'The news asks once when it is opened');
  if (!http.open()[0]) return;
  await http.reply(http.open()[0], ['Orbit is hiring']);
  t.equal(view.texts('li'), ['Orbit is hiring'], 'And shows the answer');
  t.equal(await asked(() => clock.tick(20_000)), 2, 'Then every 10 seconds');
  await view.click('.search');
  t.equal(view.el('input')?.value, 'vue pune', 'The search still has its text', `The field has "${view.el('input')?.value}" in it: the tab was made new.`);
  const hidden = await asked(() => clock.tick(60_000));
  t.equal(hidden, 0, 'While it is hidden the news asks nothing', `The hidden tab sent ${hidden} requests in a minute.`);
  t.equal(await asked(() => view.click('.news')), 1, 'Coming back it asks at once');
  t.equal(await asked(() => clock.tick(10_000)), 1, 'And goes on every 10 seconds, with one timer');
  await view.unmount();
  t.equal(await asked(() => clock.tick(60_000)), 0, 'After the tabs are gone nothing asks');
}
