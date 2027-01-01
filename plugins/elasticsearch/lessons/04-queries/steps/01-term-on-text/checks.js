export default async function check(ctx, t) {
  const { findByName, findByBrand, findByTags } = await ctx.load(['findByName', 'findByBrand', 'findByTags']);
  const { client, data } = ctx;
  await ctx.products();
  const want = (test) => data.products.filter(test).map((p) => p.sku).sort();
  const run = async (label, fn) => {
    const r = await ctx.call(label, fn);
    return Array.isArray(r) ? [...r].sort() : r;
  };
  t.equal(await run('findByName runs', () => findByName(client, 'Wireless')), want((p) => /wireless/i.test(p.name)), 'findByName("Wireless") finds the wireless products');
  t.equal(await run('findByName with two words', () => findByName(client, 'Wireless Mouse')), want((p) => /\b(wireless|mouse)\b/i.test(p.name)), 'Two words: one of them is enough');
  t.equal(await run('findByBrand runs', () => findByBrand(client, 'Klikk')), want((p) => p.brand === 'Klikk'), 'findByBrand("Klikk") finds the brand');
  t.equal(await run('findByBrand with a part', () => findByBrand(client, 'Kli')), [], 'Part of a brand is not the brand');
  t.equal(await run('findByTags runs', () => findByTags(client, ['usb-c'])), want((p) => p.tags.includes('usb-c')), 'findByTags(["usb-c"]) finds the tag');
  t.equal(await run('findByTags with two tags', () => findByTags(client, ['usb-c', 'travel'])), want((p) => p.tags.includes('usb-c') || p.tags.includes('travel')), 'Two tags: one of them is enough');
}
