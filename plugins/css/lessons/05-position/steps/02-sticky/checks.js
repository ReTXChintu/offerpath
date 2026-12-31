export default async function check(ctx, t) {
  const bar = await ctx.style('.bar', ['position', 'top']);
  t.ok(bar.position === 'sticky', 'The bar is still position: sticky', 'Keep position: sticky on the bar: fixed would take it out of the flow and hide the content under it.');
  t.ok(bar.top === '0px', 'It has an offset: top: 0', `The bar's top is "${bar.top}". Without an offset, sticky has nothing to stick to.`);
  const before = await ctx.box('.bar');
  t.ok(near(before.top, 0), 'Before scrolling, the bar is at the top of the page');

  const scrolled = await ctx.scrollTo(700);
  const after = await ctx.box('.bar');
  t.ok(scrolled > 600, 'The page scrolls', 'The page should still be taller than the viewport.');
  t.ok(near(after.top, 0), 'After scrolling 700 px down, the bar is still at the top of the viewport', `After scrolling 700 px the bar is at ${round(after.top)} px: it scrolled away. Does one of its ancestors have overflow set?`);
  const top = await ctx.topAt('.bar');
  t.ok(!!top && (top.self || top.inside), 'It is in front of the content that scrolls under it');
  await ctx.scrollTo(0);
}
