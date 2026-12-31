export default async function check(ctx, t) {
  await looks(ctx, t, '#kicker', { 'font-size': 14, 'font-weight': '500', 'text-transform': 'uppercase', 'letter-spacing': 0.35 }, 'The kicker: small, medium, wide capitals');
  const spacing = px(await ctx.style('#kicker', 'letter-spacing'));
  t.ok(Math.abs(spacing - 0.35) < 0.05, 'The kicker’s letters are 0.025em apart', `Its letter spacing is ${spacing}px; 0.025em of 14px is 0.35px.`);
  await looks(ctx, t, '#title', { 'font-size': 30, 'font-weight': '700' }, 'The title: 1.875rem, bold');
  const tight = px(await ctx.style('#title', 'letter-spacing'));
  t.ok(Math.abs(tight + 0.75) < 0.05, 'The title is set tighter', `Its letter spacing is ${tight}px; -0.025em of 30px is -0.75px.`);
  await looks(ctx, t, '#text', { 'font-size': 16, 'line-height': 28 }, 'The text: 1rem on lines of 1.75rem');
  const wide = await ctx.box('#text', { width: 1600 });
  t.ok(wide && wide.width > 350 && wide.width < 800, 'The text has a comfortable line length', `On a wide screen the text is ${wide && wide.width}px wide. Limit it to about 65 characters.`);
  await readable(ctx, t, ['#kicker', '#text', '#title'], 'All three reach 4.5:1');
  utilitiesOnly(ctx, t);
}
