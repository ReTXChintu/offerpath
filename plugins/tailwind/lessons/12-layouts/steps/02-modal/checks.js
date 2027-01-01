export default async function check(ctx, t) {
  await looks(ctx, t, '#overlay', { 'background-color': { colour: 'black', alpha: 0.6 } }, 'The overlay is black at 60%');
  for (const [width, height] of [[1280, 800], [375, 700]]) {
    const view = { width, height };
    await ctx.scrollTo(300, view);
    const o = await ctx.box('#overlay', view);
    t.ok(near(o.top, 0) && near(o.left, 0) && o.width >= width - 20 && near(o.height, height), `The overlay covers the window (${width} by ${height}, scrolled)`, `It is ${o.width} by ${o.height}px and starts at ${o.left}, ${o.top}.`);
    await ctx.scrollTo(0, view);
    const p = await ctx.box('#panel', view);
    const o2 = await ctx.box('#overlay', view);
    t.ok(near(centerX(p), centerX(o2), 2) && near(centerY(p), centerY(o2), 2), `The panel is centred (${width} by ${height})`, `Its middle is at ${round(centerX(p))}, ${round(centerY(p))}; the window’s is at ${round(centerX(o2))}, ${round(centerY(o2))}.`);
    t.ok(p.width <= 449 && p.left >= 15.5 && p.right <= o2.right - 15.5, `At most 28rem wide, 1rem from the sides (${width} px)`, `It is ${p.width}px wide and ${p.left}px from the left edge.`);
  }
  const wide = await ctx.box('#panel', LAPTOP);
  t.ok(near(wide.width, 448), 'It uses its 28rem when there is room', `On a laptop it is ${wide.width}px wide.`);
  const top = await ctx.topAt('#tag');
  t.ok(!!top && !top.self, 'It is above everything else', 'The "Beta" label of the page shows on top of the modal.');

  const low = { width: 375, height: 420 };
  const p = await ctx.box('#panel', low);
  t.ok(p.top >= 15.5 && p.bottom <= 404.5, 'On a low window it keeps 1rem above and below', `In a window 420px high the panel reaches from ${p.top}px to ${p.bottom}px.`);
  const parts = await Promise.all(['#title', '#actions', '#body'].map((s) => ctx.box(s, low)));
  t.ok(parts[0].top >= p.top - 1 && parts[1].bottom <= p.bottom + 1 && parts[1].bottom <= 420 && parts[0].height > 30 && parts[1].height > 40, 'The title and the buttons stay in view', 'They are cut off or outside the panel on a low window.');
  const flow = await ctx.style('#body', 'overflow-y', low);
  t.ok((flow === 'auto' || flow === 'scroll') && parts[2].height > 40 && parts[2].bottom <= parts[1].top + 1, 'Only the text scrolls', `#body has overflow-y ${flow} and is ${parts[2].height}px high.`);
}
