export default async function check(ctx, t) {
  for (const view of [LAPTOP, PHONE]) {
    const bar = await ctx.box('.bar', view);
    const logo = await ctx.box('.logo', view);
    const group = await ctx.box('.links', view);
    const links = await ctx.boxes('.links a', view);
    const at = `at ${view.width} px`;
    t.ok(near(logo.left, bar.left + 24), `The logo is at the left edge ${at}`, `The logo starts ${round(logo.left - bar.left)} px from the bar's left edge; the padding is 24px.`);
    t.ok(near(links[2].right, bar.right - 24), `The links end at the right edge ${at}`, `The last link ends ${round(bar.right - links[2].right)} px before the bar's right edge. It should end at the padding, 24px.`);
    t.ok(near(centerY(logo), centerY(group), 2), `Logo and links are centred on each other ${at}`, `The logo's middle is at ${round(centerY(logo))} px and the links' middle at ${round(centerY(group))} px.`);
    const gaps = [links[1].left - links[0].right, links[2].left - links[1].right];
    t.ok(gaps.every((g) => near(g, 20, 1)), `20px between the links ${at}`, `The spaces between the links are ${gaps.map(round).join(' and ')} px.`);
  }
  const group = await ctx.style('.links', ['display', 'column-gap']);
  t.ok(group.display === 'flex' && group['column-gap'] === '20px', 'The space comes from gap on the links\' container', `The links' container has display: ${group.display} and a gap of ${group['column-gap']}.`);
  const margins = await ctx.styles('.links a', 'margin-left');
  t.ok(margins.every((m) => m === '0px'), 'No margins on the links');
}
