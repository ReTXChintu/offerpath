export default async function check(ctx, t) {
  const views = [
    [{ width: 1280, height: 800 }, 'a laptop'],
    [{ width: 375, height: 800 }, 'a phone'],
    [{ width: 1000, height: 500 }, 'a short, wide window'],
  ];
  for (const [view, name] of views) {
    const stage = await ctx.box('.stage', view);
    const box = await ctx.box('.box', view);
    t.ok(near(stage.height, view.height) && near(stage.width, view.width), `The stage fills the viewport on ${name}`, `The stage is ${round(stage.width)} by ${round(stage.height)} px in a ${view.width} by ${view.height} px viewport. It needs a height to centre in.`);
    t.ok(near(centerX(box), view.width / 2), `The box is centred horizontally on ${name}`, `The box's middle is at ${round(centerX(box))} px; the viewport's is at ${view.width / 2} px.`);
    t.ok(near(centerY(box), view.height / 2), `The box is centred vertically on ${name}`, `The box's middle is at ${round(centerY(box))} px from the top; the viewport's is at ${view.height / 2} px.`);
  }
  await fits(ctx, t, PHONE);
}
