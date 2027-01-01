export default async function check(ctx, t) {
  const code = loadOrFail(ctx, t, ctx.files['component.js'], ['gridClass']);
  if (!code) return;
  for (const [n, want] of [[2, 2], [3, 3], [4, 4], [7, 1], [undefined, 1]]) {
    const classes = String(code.gridClass(n));
    await ctx.setAttr('#grid', 'class', classes);
    const got = columns(await ctx.boxes('#grid > p'));
    t.ok(got === want, `gridClass(${n}): ${plural(want, 'column')}`, `It returns "${classes}", which gives ${plural(got, 'column')}.`);
  }
  await ctx.setAttr('#grid', 'class', String(code.gridClass(3)));
  await looks(ctx, t, '#grid', { 'column-gap': 16 }, 'The gap is still 1rem');
}
