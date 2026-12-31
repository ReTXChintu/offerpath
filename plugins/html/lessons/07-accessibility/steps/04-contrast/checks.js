export default async function check(ctx, t) {
  const reaches = async (selector, what, need) => {
    const c = await ctx.contrast(selector);
    if (!c) return void t.fail(`${what} reaches ${need}:1`, `Keep the element that matches ${selector}.`);
    t.ok(c.ratio >= need, `${what} reaches ${need}:1 (it is ${c.ratio}:1)`, `${c.color} on ${c.background} is ${c.ratio}:1. It needs at least ${need}:1.`);
  };
  await reaches('.muted', 'The grey note', 4.5);
  await reaches('.btn', 'The button', 4.5);
  await reaches('.badge', 'The badge', 4.5);

  const price = await ctx.contrast('.price');
  t.ok(!!price && price.large && price.ratio >= 3, 'The large price reaches the 3:1 that large text needs', price ? `The price is ${price.fontSize}px at ${price.ratio}:1. Leave it large (24 px or more) and at 3:1 or better.` : 'Keep the price.');
  t.ok((await ctx.style('.btn', 'color')) === 'rgb(255, 255, 255)', 'The button text is still white', 'Keep the white text on the button and darken its background instead.');
  const body = await ctx.contrast('h1');
  t.ok(!!body && body.ratio >= 4.5, 'The heading is still easy to read');
}
