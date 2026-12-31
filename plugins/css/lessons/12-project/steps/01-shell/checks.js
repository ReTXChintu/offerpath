export default async function check(ctx, t) {
  const parts = async (view) => ({
    top: await ctx.box('.topbar', view),
    side: await ctx.box('.sidebar', view),
    main: await ctx.box('.main', view),
  });

  for (const view of [PHONE, TABLET]) {
    const { top, side, main } = await parts(view);
    const stacked = near(top.top, 0) && near(side.top, top.bottom) && near(main.top, side.bottom) && [top, side, main].every((b) => near(b.width, view.width));
    t.ok(stacked, `One column at ${view.width} px: top bar, menu, main`, `At ${view.width} px the parts should be stacked and as wide as the viewport.`);
    t.ok(near(main.bottom, 800), `The main row takes the leftover height at ${view.width} px`, `The main area ends at ${round(main.bottom)} px in an 800 px viewport. Its row should be 1fr.`);
  }

  const { top, side, main } = await parts(LAPTOP);
  t.ok(near(side.left, 0) && near(side.width, 220), 'On a laptop the menu is a 220px column on the left', `The menu starts at ${round(side.left)} px and is ${round(side.width)} px wide.`);
  t.ok(near(side.top, 0) && near(side.height, 800), 'The menu is as tall as the whole app', `The menu is ${round(side.height)} px tall in an 800 px viewport. It should span both rows.`);
  t.ok(near(top.left, 220) && near(top.right, 1280) && near(top.top, 0), 'The top bar is to the right of the menu, at the top', `The top bar runs from ${round(top.left)} to ${round(top.right)} px.`);
  t.ok(near(main.left, 220) && near(main.top, top.bottom) && near(main.right, 1280), 'The main area is under the top bar', `The main area starts at ${round(main.left)}, ${round(main.top)} px.`);

  const areas = await ctx.style('.app', 'grid-template-areas', LAPTOP);
  t.ok(/"side top"\s+"side main"/.test(areas), 'The wide layout is drawn with named areas', `On a laptop grid-template-areas is ${areas}.`);
  const queries = [...new Set(mine(await ctx.rules()).flatMap((r) => r.media))];
  t.ok(queries.length > 0 && queries.every((q) => /min-width/.test(q)), 'Mobile first: a min-width media query', 'Write the wide layout in a media query for min-width: 900px.');

  // A long page, scrolled: the top bar stays.
  for (const view of [PHONE, LAPTOP]) {
    await ctx.setAttr('.main', 'style', 'min-height: 2400px', view);
    await ctx.scrollTo(600, view);
    const bar = await ctx.box('.topbar', view);
    const onTop = await ctx.topAt('.topbar', view);
    t.ok(near(bar.top, 0) && !!onTop && (onTop.self || onTop.inside), `The top bar stays at the top when the page scrolls, at ${view.width} px`, `After scrolling 600 px the top bar is at ${round(bar.top)} px.`);
  }
}
