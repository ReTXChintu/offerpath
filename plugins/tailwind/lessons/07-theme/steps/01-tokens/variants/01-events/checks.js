export default async function check(ctx, t) {
  const a = await ctx.style('#a', ['background-color', 'color', 'border-top-left-radius']);
  t.ok(sameColour(a['background-color'], 'rgb(15, 118, 110)'), 'bg-accent is #0f766e', `The background is ${a['background-color']}.`);
  t.ok(sameColour(a.color, 'rgb(240, 253, 250)'), 'text-on-accent is #f0fdfa', `The text is ${a.color}.`);
  t.ok(near(px(a['border-top-left-radius']), 14, 0.6), 'rounded-ticket is 0.875rem', `The radius is ${a['border-top-left-radius']}.`);
  t.ok(near(px(await ctx.style('#title', 'font-size')), 40, 0.6), 'text-poster is 2.5rem', `The title is ${await ctx.style('#title', 'font-size')}.`);
  for (const [width, want] of [[899, 1], [900, 3]]) {
    const got = columns(await ctx.boxes('#grid > section', { width }));
    t.ok(got === want, `${plural(want, 'column')} at ${width} px`, `At ${width} px there ${got === 1 ? 'is' : 'are'} ${plural(got, 'column')}, not ${want}.`);
  }
}
