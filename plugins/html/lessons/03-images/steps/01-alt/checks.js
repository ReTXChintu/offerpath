export default async function check(ctx, t) {
  const images = await ctx.all('img');
  const missing = images.filter((img) => !('alt' in img.attrs));
  t.ok(images.length === 4 && missing.length === 0, 'Every image has an alt attribute', missing.length ? `The image "${missing[0].attrs.src}" has no alt attribute, so a screen reader reads its file name.` : 'Keep the four images.');

  const home = lower(await ctx.name('header a'));
  t.ok(home.includes('home'), 'The logo link says where it goes', `A screen reader calls the logo link "${home}". Say where it goes: the home page.`);

  const team = squash(await ctx.attr('#team', 'alt'));
  t.ok(team.length >= 15, 'The team photo is described', team ? `"${team}" is very short. Say what the photo shows, in at least 15 characters.` : 'The team photo needs a description.');
  const starts = (alt) => /^(an? )?(image|photo|picture|graphic|icon)\b/i.test(alt);
  t.ok(!!team && !starts(team), 'It does not start with "image of" or "photo of"', 'A screen reader already says "image". Start with what the photo shows.');

  const divider = await ctx.el('#divider');
  t.ok(!!divider && divider.attrs.alt === '', 'The divider is skipped by screen readers', divider && 'alt' in divider.attrs ? `The divider is announced as "${divider.attrs.alt}". Decoration gets an empty alt.` : 'Keep the alt attribute on the divider, with an empty value. Without it the file name is read.');
  t.ok(!!divider && divider.role === 'presentation', 'Its role is "presentation", not "image"', 'The divider is still announced as an image. Only an empty alt makes it presentational.');

  const chart = squash(await ctx.attr('#chart', 'alt'));
  t.ok(/application/i.test(chart) && !/\.(png|jpe?g|svg|webp)\b/i.test(chart), 'The chart says what it shows', `The chart's alt is "${chart}". Say what the chart shows about the applications, not its file name.`);
  t.ok(!starts(chart) || /^(bar |line |pie )?chart\b/i.test(chart), 'No alt starts with "image of"');
}
