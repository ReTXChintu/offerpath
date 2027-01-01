export default async function check(ctx, t) {
  await looks(ctx, t, '#a', { 'padding-left': 24 }, 'Tailwind 4 is loaded (its own utilities work)');
  const a = await ctx.style('#a', ['background-color', 'border-top-left-radius']);
  t.ok(sameColour(a['background-color'], 'rgb(15, 118, 110)'), 'bg-brand-700 is #0f766e', `The background is ${a['background-color']}.`);
  t.ok(sameColour(await ctx.style('#b', 'border-top-color'), 'rgb(13, 148, 136)'), 'border-brand-500 is #0d9488', `The border is ${await ctx.style('#b', 'border-top-color')}.`);
  t.ok(near(px(a['border-top-left-radius']), 20, 0.6), 'rounded-card is 1.25rem', `The radius is ${a['border-top-left-radius']}.`);
  const bg = () => ctx.style('body', 'background-color');
  t.ok(isColour(await bg(), 'slate-950'), 'Dark inside .dark, on a light system', `The page is ${await bg()}.`);
  await ctx.setAttr('html', 'class', null);
  await ctx.emulate({ scheme: 'dark' });
  t.ok(isColour(await bg(), 'white'), 'Light without .dark, on a dark system', `The page is ${await bg()}.`);
  const gap = async (width) => {
    const a = await ctx.box('#a', { width });
    const b = await ctx.box('#b', { width });
    return round(b.top - a.bottom);
  };
  t.ok(near(await gap(599), 0) && near(await gap(600), 24), 'tab:stack works from 600 px up', `The gap is ${await gap(599)}px at 599 px and ${await gap(600)}px at 600 px. A utility can take a breakpoint, a plain class can’t.`);
}
