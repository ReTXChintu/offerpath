export default async function check(ctx, t) {
  const a = await ctx.style('#a', ['background-color', 'color', 'border-top-left-radius']);
  t.ok(sameColour(a['background-color'], 'rgb(109, 40, 217)'), 'bg-brand is #6d28d9', `The background is ${a['background-color']}.`);
  t.ok(sameColour(a.color, 'rgb(245, 243, 255)'), 'text-on-brand is #f5f3ff', `The text is ${a.color}.`);
  t.ok(sameColour(await ctx.style('#b', 'border-top-color'), 'rgb(109, 40, 217)'), 'border-brand comes with the same token', `The border is ${await ctx.style('#b', 'border-top-color')}.`);
  t.ok(near(px(a['border-top-left-radius']), 20, 0.6), 'rounded-card is 1.25rem', `The radius is ${a['border-top-left-radius']}.`);
  t.ok(/^"?Georgia"?, serif$/.test(await ctx.style('#title', 'font-family')), 'font-display is Georgia, serif', `The font is ${await ctx.style('#title', 'font-family')}.`);
  for (const [width, want] of [[599, 1], [600, 2]]) {
    const got = columns(await ctx.boxes('#grid > section', { width }));
    t.ok(got === want, `${plural(want, 'column')} at ${width} px`, `At ${width} px there ${got === 1 ? 'is' : 'are'} ${plural(got, 'column')}, not ${want}.`);
  }
  t.ok(ctx.unknown.length === 0, 'Every class on the page has CSS', `Still without CSS: ${ctx.unknown.join(' ')}`);
}
