export default async function check(ctx, t) {
  const [bar, title, button, cards] = await Promise.all(['#bar', '#title', '#new', '#cards'].map((s) => ctx.box(s)));
  t.ok(near(title.left, bar.left) && near(button.right, bar.right) && near(centerY(title), centerY(button)), 'The bar: title left, button right, on one middle line', 'They are not at the two ends of one row.');
  t.ok(near(cards.top - bar.bottom, 16), 'One rem below the bar (Bootstrap’s mb-3)', `There are ${round(cards.top - bar.bottom)}px below it, not 16px.`);
  await looks(ctx, t, '#new', { 'background-color': { colour: 'blue-600' }, color: { colour: 'white' }, 'padding-top': 6, 'padding-left': 12, 'border-top-left-radius': 6 }, 'The button looks like btn btn-primary');
  if ((await ctx.count('#cards article')) !== 4) return t.fail('Four cards', 'Keep the four article elements.');
  for (const [width, want] of [[375, 1], [768, 2], [1000, 2], [1024, 3]]) {
    const boxes = await ctx.boxes('#cards article', { width });
    const got = columns(boxes);
    t.ok(got === want, `${plural(want, 'column')} at ${width} px`, `At ${width} px there ${got === 1 ? 'is' : 'are'} ${plural(got, 'column')}, not ${want}.`);
  }
  const phone = await ctx.boxes('#cards article', PHONE);
  const laptop = await ctx.boxes('#cards article', LAPTOP);
  t.ok(near(phone[1].top - phone[0].bottom, 16) && near(laptop[1].left - laptop[0].right, 16), 'A 1rem gap between the cards (g-3)', `It is ${round(phone[1].top - phone[0].bottom)}px between rows and ${round(laptop[1].left - laptop[0].right)}px between columns.`);
  await looks(ctx, t, '#cards article', { 'padding-left': 16, 'padding-top': 16, 'border-top-width': 1, 'border-top-style': 'solid', 'border-top-color': { colour: 'slate-300' }, 'border-top-left-radius': 6 }, 'The cards: border, radius and Bootstrap’s p-3');
  await fits(ctx, t, PHONE);
}
