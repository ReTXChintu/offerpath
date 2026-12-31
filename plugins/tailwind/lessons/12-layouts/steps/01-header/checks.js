export default async function check(ctx, t) {
  const bg = colourOf(await ctx.style('#top', 'background-color'));
  t.ok(!!bg && bg.alpha >= 0.795, 'The header has a background of its own', bg && bg.alpha > 0 ? `It is only ${Math.round(bg.alpha * 100)}% opaque.` : 'It is transparent: the page scrolls visibly through it.');
  const height = (await ctx.box('#top')).height;
  t.ok(near(height, 64), 'The header keeps its height', `It is ${height}px high, not 64px.`);
  const main = await ctx.box('main');
  t.ok(near(main.top, 64), 'At the top of the page nothing is hidden under it', `The content starts at ${main.top}px. Should the header stay in the flow?`);
  await ctx.scrollTo(700);
  const box = await ctx.box('#top');
  t.ok(near(box.top, 0) && near(box.width, 1280), 'It stays at the top while the page scrolls', `After scrolling by 700px it is at ${box.top}px.`);
  // Scroll until the label's middle is in the header's band.
  await ctx.scrollTo(0);
  const label = await ctx.box('#label');
  await ctx.scrollTo(Math.round(centerY(label) - 32));
  const top = await ctx.topAt('#label');
  t.ok(!!top && !top.self && !top.inside, 'Nothing paints over it', 'The "New" label shows on top of the header. A positioned element later in the page wins unless the header has a higher layer.');
  await ctx.scrollTo(0);
  for (const id of ['pricing', 'faq']) {
    const of = async (sel) => px(await ctx.style(sel, 'scroll-margin-top'));
    const room = Math.max(await of(`#${id}`), px(await ctx.style('html', 'scroll-padding-top')));
    t.ok(room >= 64, `A link to #${id} stops below the header`, `The browser scrolls the section to ${room}px from the top, and the header covers the first 64px.`);
  }
}
