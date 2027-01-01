export default async function check(ctx, t) {
  await looks(ctx, t, '#bar', { 'padding-top': 12, 'padding-left': 12, 'column-gap': 12 }, 'The bar: 12px of padding and 12px gaps');
  const avatar = await ctx.box('#avatar');
  t.ok(avatar && near(avatar.width, 40, 0.6) && near(avatar.height, 40, 0.6), 'The avatar is 40px by 40px', `It is ${avatar && avatar.width}px by ${avatar && avatar.height}px.`);
  await looks(ctx, t, '#save', { 'padding-left': 16, 'padding-right': 16, 'padding-top': 8, 'padding-bottom': 8 }, 'The button: 16px at the sides, 8px above and below');
  const all = (await ctx.all('body, body *')).flatMap((e) => e.classes);
  const custom = all.filter((c) => /\[/.test(c));
  t.ok(custom.length === 0, 'No square brackets left', `Still there: ${custom.join(' ')}`);
  utilitiesOnly(ctx, t);
}
