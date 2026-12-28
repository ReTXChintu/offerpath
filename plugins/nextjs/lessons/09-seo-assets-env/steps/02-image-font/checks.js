// next/image with a static import and preload; next/font/local on the wrapper.
export default async function check(ctx, t) {
  const src = ctx.has('app/exercises/21-image-font/page.tsx', [
    [/from\s+["']next\/image["']/, 'It imports Image from next/image', 'Import Image from next/image.'],
    [/<img\b/, 'No plain <img> is left', 'Replace the <img> with Image.', true],
    [/import\s+\w+\s+from\s+["']\.\/hero\.png["']/, 'The picture is a static import of ./hero.png', 'Import the picture from ./hero.png, so Next knows its size.'],
    [/from\s+["']next\/font\/local["']/, 'It imports next/font/local', 'Import localFont from next/font/local.'],
    [/localFont\s*\(\s*\{[^}]*\.\/fonts\/Geist-Regular\.woff2/, 'It loads ./fonts/Geist-Regular.woff2', 'Call localFont with src set to the font path.'],
    [/className=\{\s*\w+\.className\s*\}/, 'The font\'s className is on the wrapper', 'Put the font object\'s className on the wrapper div.'],
  ]);
  if (src) {
    const call = src.search(/localFont\s*\(/);
    const component = src.search(/export\s+default\s+function/);
    t.ok(call >= 0 && component >= 0 && call < component, 'The font is loaded at module level', 'Call localFont above the component, at the top level of the file.');
  }
  const r = await ctx.get('/exercises/21-image-font');
  if (ctx.down(r)) return;
  t.ok(r.status === 200, 'The page answers 200', `Got ${r.status}. Look at the dev server output below.`);
  t.ok(/<img[^>]*src="\/_next\/image\?url=/.test(r.html), 'The image is served by the optimizer (/_next/image)', 'Render Image with the imported picture as src.');
  t.ok(/<img[^>]*alt="Mountains at sunset"/.test(r.html), 'The image has the alt text', 'Add alt="Mountains at sunset".');
  t.ok(/<img[^>]*width="640"[^>]*height="360"|<img[^>]*height="360"[^>]*width="640"/.test(r.html), 'The image has its width and height (no layout shift)', 'A static import gives Image the size: 640 by 360.');
  t.ok(/<link[^>]*rel="preload"[^>]*as="image"|<link[^>]*as="image"[^>]*rel="preload"/.test(r.html), 'The image is preloaded (the LCP image)', 'Add the preload prop to Image.');
}
