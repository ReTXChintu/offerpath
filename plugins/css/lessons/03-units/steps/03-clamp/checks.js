export default async function check(ctx, t) {
  const at = async (width) => px(await ctx.style('.hero-title', 'font-size', { width }));
  const tiny = await at(320);
  const phone = await at(375);
  const tablet = await at(768);
  const laptop = await at(1280);
  const huge = await at(2400);

  t.ok(tiny >= 24 && phone >= 24, 'Never smaller than 24px', `At 320 px wide the title is ${round(tiny)} px. The minimum is 1.5rem.`);
  t.ok(near(laptop, 48, 0.5), 'It reaches 48px on a laptop', `At 1280 px wide the title is ${round(laptop)} px. It should have reached its maximum, 48px.`);
  t.ok(near(huge, 48, 0.5), 'Never larger than 48px', `At 2400 px wide the title is ${round(huge)} px. The maximum is 3rem.`);
  t.ok(phone < tablet && tablet < laptop, 'It grows with the viewport: phone, tablet, laptop', `The sizes are ${round(phone)}, ${round(tablet)} and ${round(laptop)} px at 375, 768 and 1280 px. Each should be larger than the one before.`);

  const rules = mine(await ctx.rules());
  const title = rulesFor(rules, '.hero-title');
  t.ok(title.length === 1 && title[0].media.length === 0, 'One rule for the title, and no media query', `There are ${plural(title.length, 'rule')} for .hero-title${title.some((r) => r.media.length) ? ', some inside media queries' : ''}. clamp() replaces them all.`);
  t.ok(title.some((r) => /clamp\(/.test(r.text)), 'The size is a clamp()', 'Set the title\'s font-size with clamp(min, preferred, max).');

  // The limits are in rem, so they follow the user's font size.
  await ctx.setAttr('html', 'style', 'font-size: 20px', { width: 2400 });
  const zoomed = px(await ctx.style('.hero-title', 'font-size', { width: 2400 }));
  t.ok(near(zoomed, 60, 0.5), 'The limits are in rem: with a 20px browser font size the maximum is 60px', `With the browser's font size at 20px the largest title is ${round(zoomed)} px. Write the limits in rem (3rem is then 60px).`);
}
