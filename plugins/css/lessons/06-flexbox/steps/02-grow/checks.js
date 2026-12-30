export default async function check(ctx, t) {
  const SMALL = { width: 320 };
  const natural = (await ctx.boxes('.btn', LAPTOP)).map((b) => b.width);
  for (const view of [LAPTOP, TABLET, SMALL]) {
    const bar = await ctx.box('.toolbar', view);
    const search = await ctx.box('.search', view);
    const buttons = await ctx.boxes('.btn', view);
    const room = bar.width - buttons[0].width - buttons[1].width - 24;
    t.ok(near(search.width, room, 2) && near(buttons[1].right, bar.right, 2), `The search field takes all the room the buttons leave at ${view.width} px`, `At ${view.width} px the field is ${round(search.width)} px wide. The buttons leave ${round(room)} px.`);
    t.ok(buttons.every((b, i) => near(b.width, natural[i], 1)), `The buttons keep their natural width at ${view.width} px`, 'The buttons should not grow or shrink.');
  }
  await fits(ctx, t, SMALL);
  const all = await ctx.boxes('.toolbar > *', SMALL);
  t.ok(rows(all) === 1, 'Everything stays on one line on a small phone');
}
