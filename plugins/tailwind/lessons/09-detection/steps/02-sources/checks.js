export default async function check(ctx, t) {
  await looks(ctx, t, '#panel', { 'padding-left': 32, 'border-top-left-radius': 16, 'background-color': { colour: 'slate-900' }, 'border-top-color': { colour: 'slate-700' } }, 'The package’s panel has its styles');
  await looks(ctx, t, '#heading', { 'font-size': 20, 'font-weight': '600' }, 'And its heading');
  for (const colour of ['green-700', 'amber-700', 'red-700']) {
    await ctx.setAttr('#banner', 'class', `rounded-lg p-4 bg-${colour}`);
    const bg = await ctx.style('#banner', 'background-color');
    t.ok(isColour(bg, colour), `The banner can be ${colour}`, `With bg-${colour} its background is ${bg}.`);
  }
  t.ok(/source\(\s*none\s*\)/.test(ctx.css.replace(/\/\*[\s\S]*?\*\//g, '')), 'The project still lists its sources itself', 'Keep source(none) on the import.');
}
