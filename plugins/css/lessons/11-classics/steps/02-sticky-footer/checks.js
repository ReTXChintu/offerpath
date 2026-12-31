export default async function check(ctx, t) {
  for (const view of [{ width: 1280, height: 800 }, { width: 375, height: 700 }]) {
    const top = await ctx.box('.top', view);
    const content = await ctx.box('.content', view);
    const foot = await ctx.box('.foot', view);
    const at = `in a ${view.width} by ${view.height} px viewport`;
    t.ok(near(foot.bottom, view.height), `With short content the footer sits at the bottom ${at}`, `The footer ends at ${round(foot.bottom)} px; the viewport is ${view.height} px tall.`);
    t.ok(near(top.top, 0) && near(content.top, top.bottom) && near(content.bottom, foot.top), `The main part takes the space between header and footer ${at}`, `The main part runs from ${round(content.top)} to ${round(content.bottom)} px; the footer starts at ${round(foot.top)} px.`);
  }

  const positions = await ctx.styles('.top, .content, .foot', 'position');
  t.ok(positions.every((p) => p === 'static') && (await ctx.style('body', 'position')) === 'static', 'Nothing is positioned', 'Don\'t use position: the footer must stay in the flow, or it will cover long content.');

  // A long page: the footer comes after the content.
  await ctx.setAttr('.content', 'style', 'min-height: 2000px');
  const content = await ctx.box('.content');
  const foot = await ctx.box('.foot');
  const doc = await ctx.doc();
  t.ok(foot.top >= content.bottom - 0.5 && content.height >= 2000, 'With long content the footer comes after it', `With 2000 px of content the footer starts at ${round(foot.top)} px, but the content ends at ${round(content.bottom)} px: it is drawn over the content. Use min-height on the page, not height.`);
  t.ok(doc.scrollHeight >= 2000, 'And the page scrolls');
}
