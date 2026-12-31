export default async function check(ctx, t) {
  const hero = await ctx.el('#hero');
  if (!t.ok(!!hero, 'The hero image is there', 'Keep the image with id="hero".')) return;
  const files = srcset(hero.attrs.srcset);
  t.ok(files.length >= 3, 'The hero offers at least three files', hero.attrs.srcset ? `Its srcset lists ${plural(files.length, 'file')}. Offer at least three sizes.` : 'The hero has no srcset, so every screen downloads the same 1600 px file.');
  const widths = files.map((f) => f.width);
  t.ok(files.length > 0 && widths.every((w) => w > 0) && new Set(widths).size === widths.length, 'Each file says its width (400w, 800w…)', 'Follow every file in the srcset with its real width and the letter w, each one different.');
  t.ok(!!squash(hero.attrs.sizes), 'sizes says how wide the image is shown', 'With width descriptors the browser also needs sizes, or it assumes the full viewport width.');
  t.ok(!!hero.attrs.src, 'src stays as the fallback');
  t.ok(lower(hero.attrs.loading) !== 'lazy', 'The hero is not lazy', 'The image at the top should load at once. Lazy loading would delay it.');
  t.ok(lower(hero.attrs.fetchpriority) === 'high', 'The hero has a high fetch priority', 'Mark the hero with fetchpriority="high".');

  const images = await ctx.all('img');
  const unsized = images.filter((img) => !(parseInt(img.attrs.width, 10) > 0 && parseInt(img.attrs.height, 10) > 0));
  t.ok(unsized.length === 0, 'Every image has width and height', `${plural(unsized.length, 'image has', 'images have')} no width and height, so the page jumps when ${unsized.length === 1 ? 'it loads' : 'they load'}.`);

  const photos = await ctx.all('img.photo');
  t.ok(photos.length === 2 && photos.every((p) => lower(p.attrs.loading) === 'lazy'), 'The photos further down load lazily', 'Give both office photos loading="lazy": the visitor has to scroll to them.');
  t.ok(images.every((img) => squash(img.attrs.alt).length > 10), 'The alt texts are still there', 'Keep the alt text of every image.');
}
