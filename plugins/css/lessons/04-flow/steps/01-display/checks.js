export default async function check(ctx, t) {
  const menu = await ctx.box('.side');
  const links = await ctx.boxes('.side a');
  t.ok(links.length === 3 && rows(links) === 3 && columns(links) === 1, 'The three links are one under the other', `The links form ${plural(rows(links), 'row')}. Each should start on its own line.`);
  // 220px wide, minus 8px of padding on each side.
  t.ok(links.every((l) => near(l.width, menu.width - 16)), 'Each link fills the menu\'s width', `A link is ${round(links[0]?.width)} px wide. The menu has ${round(menu.width - 16)} px of room.`);
  t.ok(links.length === 3 && links[1].top >= links[0].bottom - 0.5 && links[2].top >= links[1].bottom - 0.5, 'Their padding no longer overlaps', 'The links\' boxes overlap: as inline elements their vertical padding takes no space.');

  const tags = await ctx.boxes('.tag');
  t.ok(tags.length === 3 && tags.every((b) => near(b.width, 96) && near(b.height, 32)), 'Each tag is 96 by 32 px', `A tag is ${round(tags[0]?.width)} by ${round(tags[0]?.height)} px. As an inline element it ignores width and height.`);
  t.ok(rows(tags) === 1, 'The tags stay next to each other', 'The tags should stay on one line: block would give each its own.');
  t.ok((await ctx.style('.side', 'display')) === 'block' && (await ctx.style('.tags', 'display')) === 'block', 'Only the links and the tags changed', 'Leave the menu and the tags\' paragraph as they are, and change the display of the links and of the tags.');
}
