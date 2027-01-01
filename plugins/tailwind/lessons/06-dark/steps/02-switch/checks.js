export default async function check(ctx, t) {
  const cases = [
    ['dark', 'light', 'slate-950', 'slate-400'],
    ['dark', 'dark', 'slate-950', 'slate-400'],
    ['light', 'dark', 'white', 'slate-600'],
    ['light', 'light', 'white', 'slate-600'],
  ];
  for (const [theme, scheme, page, text] of cases) {
    await ctx.setAttr('html', 'data-theme', theme);
    await ctx.emulate({ scheme });
    const label = `Switch on ${theme}, system in ${scheme} mode: the page is ${theme}`;
    const bg = await ctx.style('body', 'background-color');
    const color = await ctx.style('#note', 'color');
    t.ok(isColour(bg, page) && isColour(color, text), label, `The page’s background is ${bg} and the text ${color}. ${theme === 'light' ? 'Does dark: still listen to the system?' : 'dark: classes should apply inside data-theme="dark".'}`);
  }
  await ctx.setAttr('html', 'data-theme', null);
  t.ok(isColour(await ctx.style('body', 'background-color'), 'white'), 'Without the attribute the page is light', 'dark: applies although data-theme isn’t there.');
}
