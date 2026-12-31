export default async function check(ctx, t) {
  for (const view of [LAPTOP, PHONE]) {
    const row = await ctx.box('.row', view);
    const cols = await ctx.boxes('.col', view);
    t.ok(cols.length === 2 && rows(cols) === 1, `The two columns sit side by side at ${view.width} px`, `At ${view.width} px the second column wraps under the first: each one is ${round(cols[0]?.width)} px wide in a ${round(row?.width)} px row.`);
    t.ok(cols.length === 2 && cols.every((c) => near(c.width, row.width / 2)), `Each column is exactly half of the row at ${view.width} px`, `A column is ${round(cols[0]?.width)} px wide. Half of the row is ${round(row?.width / 2)} px: padding and border must be inside the 50%.`);
  }
  const sizing = await ctx.style('.col', ['box-sizing', 'padding-left', 'border-left-width']);
  t.ok(sizing['padding-left'] === '20px' && sizing['border-left-width'] === '2px', 'The columns keep their padding and border', 'Keep padding: 20px and the 2px border on the columns.');
  t.ok((await ctx.style('h2', 'box-sizing')) === 'border-box' && (await ctx.style('body', 'box-sizing')) === 'border-box', 'Every element uses border-box, not only the columns', 'Use the universal selector, so the rule covers every element.');
  t.ok((await ctx.style('.col', 'box-sizing', { pseudo: '::before' })) === 'border-box', '::before and ::after use it too', 'Add *::before and *::after to the same rule.');
}
