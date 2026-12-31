export default async function check(ctx, t) {
  for (const view of [LAPTOP, TABLET]) {
    const layout = await ctx.box('.layout', view);
    const filters = await ctx.box('.filters', view);
    const results = await ctx.box('.results', view);
    const at = `at ${view.width} px`;
    t.ok(near(filters.top, results.top) && results.left > filters.right, `Filters and results are side by side ${at}`, 'The results are still under the filters.');
    t.ok(near(filters.width, 240), `The filters column is 240px wide ${at}`, `The filters column is ${round(filters.width)} px wide.`);
    t.ok(near(results.left - filters.right, 24), `24px between the columns ${at}`, `There are ${round(results.left - filters.right)} px between the columns.`);
    t.ok(near(results.right, layout.right), `The results take the rest of the width ${at}`, `The results end ${round(layout.right - results.right)} px before the layout's right edge.`);
  }
  const filters = await ctx.box('.filters');
  const results = await ctx.box('.results');
  t.ok(near(filters.height, results.height), 'Both columns are the same height (grid items stretch)', `The filters are ${round(filters.height)} px tall and the results ${round(results.height)} px.`);
  t.ok((await ctx.style('.layout', 'display')) === 'grid', 'The layout is a grid', 'Use display: grid for this step.');
}
