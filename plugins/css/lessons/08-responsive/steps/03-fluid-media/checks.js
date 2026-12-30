export default async function check(ctx, t) {
  await fits(ctx, t, PHONE);
  const post = await ctx.box('.post', PHONE);
  const chart = await ctx.box('.chart', PHONE);
  t.ok(chart.width <= post.width + 0.5, 'On a phone the chart is no wider than the article', `The chart is ${round(chart.width)} px wide in a ${round(post.width)} px article.`);
  t.ok(near(chart.height, chart.width / 3, 1), 'It keeps its 3:1 shape', `The chart is ${round(chart.width)} by ${round(chart.height)} px: it is squashed. The height has to follow the width.`);

  const wide = await ctx.box('.chart', LAPTOP);
  t.ok(near(wide.width, 900) && near(wide.height, 300), 'On a laptop it keeps its natural 900 by 300 px', `On a laptop the chart is ${round(wide.width)} by ${round(wide.height)} px. Limit its width, don't set it.`);

  const code = await ctx.box('.code', PHONE);
  const overflow = await ctx.style('.code', 'overflow-x', PHONE);
  t.ok(code.width <= post.width + 0.5 && ['auto', 'scroll'].includes(overflow), 'The code block scrolls inside itself', `The code block's overflow-x is "${overflow}", so its long line widens the page.`);
  t.ok((await ctx.style('.code', 'white-space')) === 'pre', 'The code keeps its line: no wrapping', 'Keep the code on one line (white-space: pre) and let the block scroll.');
}
