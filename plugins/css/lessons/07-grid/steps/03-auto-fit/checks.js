export default async function check(ctx, t) {
  // The room is the viewport minus 24px of padding on each side; a column needs 220px, plus a 16px gap.
  const expected = [[PHONE, 1], [TABLET, 3], [LAPTOP, 5]];
  for (const [view, want] of expected) {
    const cards = await ctx.boxes('.card', view);
    const got = columns(cards);
    t.ok(got === want, `${plural(want, 'column')} at ${view.width} px`, `At ${view.width} px there ${got === 1 ? 'is' : 'are'} ${plural(got, 'column')}. With a 220px minimum, ${want} fit.`);
    t.ok(cards.every((c) => c.width >= 219.5), `No card is narrower than 220px at ${view.width} px`, `A card is ${round(Math.min(...cards.map((c) => c.width)))} px wide at ${view.width} px.`);
  }
  await fits(ctx, t, PHONE);

  const rules = mine(await ctx.rules());
  const forCards = rulesFor(rules, '.cards');
  t.ok(forCards.length === 1 && forCards[0].media.length === 0, 'One rule for the grid, and no media query', 'Delete the media queries: the one declaration replaces them.');
  t.ok((await ctx.style('.cards', 'column-gap')) === '16px', 'The gap is still 16px');

  // Only two cards left: with auto-fit they stretch across the row.
  await ctx.setAttr('.card:nth-child(n+3)', 'hidden', '');
  const grid = await ctx.box('.cards');
  const two = (await ctx.boxes('.card')).filter((c) => c.width > 0);
  t.ok(two.length === 2 && near(two[1].right, grid.right) && near(two[0].width, (grid.width - 16) / 2), 'Two cards alone share the whole width', `With only two cards, each is ${round(two[0]?.width)} px wide in a ${round(grid.width)} px row: the empty columns keep their space. Which keyword collapses them?`);
}
