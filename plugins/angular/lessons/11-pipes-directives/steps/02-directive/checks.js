/** How many click listeners the document and the window have, from now on. */
function clickListeners() {
  let n = 0;
  for (const target of [document, window])
    for (const [name, by] of [['addEventListener', 1], ['removeEventListener', -1]]) {
      const real = target[name].bind(target);
      target[name] = (type, ...rest) => {
        if (type === 'click') n += by;
        return real(type, ...rest);
      };
    }
  return () => n;
}

export default async function check(ctx, t) {
  const listening = clickListeners();
  const { FilterMenu, ClickOutside } = await ctx.load('FilterMenu', 'ClickOutside');
  const view = await ctx.render(FilterMenu);
  await view.click('button');
  t.ok(view.el('.menu'), 'The button opens the menu');
  await view.click('.menu input');
  await view.click('.menu');
  t.ok(view.el('.menu'), 'A click in the menu leaves it open', 'The menu closed after a click inside it.');
  await view.click('h1');
  t.ok(!view.el('.menu'), 'A click outside closes it', 'The menu is still open after a click on the heading.');
  t.equal(view.text('p'), 'Closed 1 times', 'One click outside is one event');
  t.equal(listening(), 0, 'With the menu gone, nobody listens any more', 'The menu is gone, and its listener is still on the document.');
  await view.click('h1');
  t.equal(view.text('p'), 'Closed 1 times', 'More clicks change nothing');
  ctx.reset();
  const heard = [];
  const other = await ctx.host('<i>out</i><b (appClickOutside)="heard()"><u>in</u></b>', {
    imports: [ClickOutside],
    props: { heard: () => heard.push(1) },
  });
  await other.click('u');
  await other.click('i');
  t.equal(heard.length, 1, 'It works on any other element too');
}
