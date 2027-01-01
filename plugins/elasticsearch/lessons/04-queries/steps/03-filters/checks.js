export default async function check(ctx, t) {
  const { search } = await ctx.load(['search']);
  const { data } = ctx;
  await ctx.products();
  const find = async (options) => {
    const r = await ctx.call(`search(${ctx.show(options)})`, () => search(ctx.client, options));
    if (Array.isArray(r) && r.every((x) => x && typeof x.sku === 'string')) return r;
    t.fail('search returns { sku, score } objects', `It returned ${ctx.show(r)}.`);
    return [];
  };
  const skus = (r) => r.map((x) => x.sku).sort();
  const want = (test) => data.products.filter(test).map((p) => p.sku).sort();
  const wireless = (p) => /wireless/i.test(p.name);

  const plain = await find({ text: 'wireless' });
  t.equal(skus(plain), want(wireless), 'Only a text: everything with the word');
  t.equal(skus(await find({ text: 'wireless', brand: 'Keyra' })), want((p) => wireless(p) && p.brand === 'Keyra'), 'With a brand');
  t.equal(skus(await find({ text: 'wireless', maxPrice: 29 })), want((p) => wireless(p) && p.price <= 29), 'With a maximum price (29 itself is fine)');
  t.equal(skus(await find({ text: 'wireless', inStock: true })), want((p) => wireless(p) && p.stock > 0), 'Only what is in stock');
  t.equal(skus(await find({ text: 'wireless', inStock: false })), want(wireless), 'inStock: false limits nothing');
  t.equal(skus(await find({ text: 'wireless', maxPrice: 0 })), [], 'A maximum price of 0 is a limit, too');
  t.equal(skus(await find({ brand: 'Sono', maxPrice: 100 })), want((p) => p.brand === 'Sono' && p.price <= 100), 'Without a text, the filters alone decide');
  t.equal((await find({})).length, 20, 'Without anything, the first 20 products');

  const all = Object.fromEntries(plain.map((x) => [x.sku, x.score]));
  const filtered = await find({ text: 'wireless', brand: 'Keyra', maxPrice: 50, inStock: true });
  t.ok(filtered.length > 0 && filtered.every((x) => Math.abs(x.score - all[x.sku]) < 1e-5), 'The filters leave the score alone', `${filtered[0]?.sku} has a score of ${all[filtered[0]?.sku]} without filters and ${filtered[0]?.score} with them. A yes-or-no question should not count for the ranking.`);
}
