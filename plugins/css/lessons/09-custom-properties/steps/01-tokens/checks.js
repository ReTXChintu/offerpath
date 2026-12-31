export default async function check(ctx, t) {
  const token = async (name) => lower(await ctx.style('html', name));
  t.ok((await token('--accent')) === '#7896f8', '--accent is #7896f8 on the root', `--accent on the root is "${await token('--accent')}".`);
  t.ok((await token('--surface')) === '#171c27', '--surface is #171c27 on the root', `--surface on the root is "${await token('--surface')}".`);
  t.ok((await token('--muted')) === '#a9b2c3', '--muted is #a9b2c3 on the root', `--muted on the root is "${await token('--muted')}".`);

  const look = async () => ({
    button: rgb(await ctx.style('.btn', 'background-color')),
    link: rgb(await ctx.style('.link', 'color')),
    badge: rgb(await ctx.style('.badge', 'border-top-color')),
    card: rgb(await ctx.style('.card', 'background-color')),
    meta: rgb(await ctx.style('.meta', 'color')),
    badgeText: rgb(await ctx.style('.badge', 'color')),
  });
  const before = await look();
  t.equal(before, { button: 'rgb(120,150,248)', link: 'rgb(120,150,248)', badge: 'rgb(120,150,248)', card: 'rgb(23,28,39)', meta: 'rgb(169,178,195)', badgeText: 'rgb(169,178,195)' }, 'The page looks exactly as before', 'A colour changed. Each property must hold the colour it replaces.');

  // Change the tokens on the page, as a theme or a script would.
  await ctx.setAttr('html', 'style', '--accent: rgb(255, 0, 0); --surface: rgb(0, 0, 255); --muted: rgb(0, 255, 0)');
  const after = await look();
  const follows = (keys, colour) => keys.filter((k) => after[k] !== colour);
  const accent = follows(['button', 'link', 'badge'], 'rgb(255,0,0)');
  t.ok(accent.length === 0, 'Changing --accent changes the button, the link and the badge\'s border', `After changing --accent, these did not follow: ${accent.join(', ')}. They still hold the colour itself.`);
  t.ok(after.card === 'rgb(0,0,255)', 'Changing --surface changes the card', 'The card\'s background does not follow --surface.');
  const muted = follows(['meta', 'badgeText'], 'rgb(0,255,0)');
  t.ok(muted.length === 0, 'Changing --muted changes both secondary texts', `After changing --muted, these did not follow: ${muted.join(', ')}.`);
}
