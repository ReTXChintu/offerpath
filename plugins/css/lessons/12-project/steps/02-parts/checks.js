export default async function check(ctx, t) {
  for (const view of [PHONE, LAPTOP]) {
    const bar = await ctx.box('.topbar', view);
    const brand = await ctx.box('.brand', view);
    const button = await ctx.box('.topbar .btn', view);
    const pad = view.width === 375 ? 16 : 16;
    t.ok(near(brand.left, bar.left + pad) && near(button.right, bar.right - pad), `Top bar: brand at the left edge, button at the right edge, at ${view.width} px`, `The brand starts at ${round(brand.left - bar.left)} px and the button ends ${round(bar.right - button.right)} px before the edge; the padding is 16px.`);
    t.ok(near(centerY(brand), centerY(button), 2), `Brand and button are centred on each other at ${view.width} px`, `Their middles are at ${round(centerY(brand))} and ${round(centerY(button))} px.`);
  }

  const phoneLinks = await ctx.boxes('.sidebar a', PHONE);
  const firstRow = phoneLinks.filter((l) => near(l.top, phoneLinks[0].top));
  const gaps = firstRow.slice(1).map((l, i) => l.left - firstRow[i].right);
  t.ok(firstRow.length >= 2 && gaps.every((g) => near(g, 4, 1)), 'On a phone the menu links sit in a row, 4px apart', firstRow.length < 2 ? 'On a phone the links should sit beside each other.' : `The spaces between the links are ${gaps.map(round).join(', ')} px.`);
  await fits(ctx, t, PHONE);

  const menu = await ctx.box('.sidebar', LAPTOP);
  const links = await ctx.boxes('.sidebar a', LAPTOP);
  t.ok(rows(links) === 4 && columns(links) === 1, 'On a laptop the links are stacked, one per row', `On a laptop the links form ${plural(rows(links), 'row')}.`);
  // The menu has 16px of padding on each side, and a 1px border on the right.
  t.ok(links.every((l) => near(l.width, menu.width - 33, 2)), 'Each link is as wide as the menu', `A link is ${round(links[0].width)} px wide; the menu has ${round(menu.width - 33)} px of room.`);

  for (const [view, want] of [[PHONE, 2], [LAPTOP, 4]]) {
    const stats = await ctx.boxes('.stat', view);
    const main = await ctx.box('.main', view);
    const got = columns(stats);
    t.ok(got === want, `${want} columns of stat cards at ${view.width} px`, `At ${view.width} px the stat cards form ${plural(got, 'column')}.`);
    const last = Math.max(...stats.map((s) => s.right));
    const pad = view.width >= 900 ? 24 : 16;
    t.ok(near(last, main.right - pad, 2) && stats.every((s) => s.width >= 139.5), `They share the full width, each at least 140px, at ${view.width} px`, `The cards end at ${round(last)} px; the main area's content ends at ${round(main.right - pad)} px.`);
  }
  const grid = rulesFor(mine(await ctx.rules()), '.stats');
  t.ok(grid.length > 0 && grid.every((r) => !r.media.length) && (await ctx.style('.stats', 'column-gap')) === '16px', 'The stat grid has a 16px gap and no media query', 'The stat cards should need no media query: let the grid choose its columns.');
}
