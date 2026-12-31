export default async function check(ctx, t) {
  const parts = async (view) => ({
    app: await ctx.box('.app', view),
    head: await ctx.box('.head', view),
    side: await ctx.box('.side', view),
    main: await ctx.box('.main', view),
    foot: await ctx.box('.foot', view),
  });

  for (const view of [TABLET, LAPTOP]) {
    const { app, head, side, main, foot } = await parts(view);
    const at = `at ${view.width} px`;
    // The shell has 12px of padding, so its content runs from 12px to (width − 12px).
    const left = app.left + 12;
    const right = app.right - 12;
    t.ok(near(head.left, left) && near(head.right, right), `The header spans both columns ${at}`, `The header runs from ${round(head.left)} to ${round(head.right)} px. It should span the whole shell.`);
    t.ok(near(side.top, main.top) && near(side.left, left) && near(side.width, 220), `The sidebar is 220px wide, beside the main area ${at}`, near(side.top, main.top) ? `The sidebar is ${round(side.width)} px wide.` : 'The sidebar and the main area are not in the same row.');
    t.ok(near(main.left, side.right + 12) && near(main.right, right), `The main area takes the rest ${at}`, `The main area runs from ${round(main.left)} to ${round(main.right)} px.`);
    t.ok(near(foot.left, left) && near(foot.right, right) && foot.top >= main.bottom, `The footer spans both columns at the bottom ${at}`, 'The footer should span the whole shell, under the sidebar and the main area.');
    t.ok(near(foot.bottom, app.bottom - 12) && near(app.height, 800) && main.height > 300, `The middle row takes the leftover height ${at}`, `The main area is ${round(main.height)} px tall in an 800 px viewport. Its row should be 1fr.`);
  }

  const phone = await parts(PHONE);
  const order = [phone.head, phone.side, phone.main, phone.foot];
  t.ok(columns(order) === 1 && order.every((b, i) => i === 0 || b.top >= order[i - 1].bottom), 'On a phone the four parts are still stacked in one column', 'Leave the phone layout as it is, and add the wider layout in a min-width media query.');

  const areas = await ctx.style('.app', 'grid-template-areas', TABLET);
  t.ok(/"head head"\s+"side main"\s+"foot foot"/.test(areas), 'The layout is drawn with named areas', `At 768 px grid-template-areas is ${areas}.`);
  const rules = mine(await ctx.rules());
  const queries = rules.filter((r) => r.media.length).flatMap((r) => r.media);
  t.ok(queries.length > 0 && queries.every((q) => /min-width/.test(q) && !/max-width/.test(q)), 'Mobile first: only min-width media queries', queries.length ? `The media queries are: ${[...new Set(queries)].join(', ')}.` : 'Add the wide layout in a media query for min-width: 768px.');
}
