export default async function check(ctx, t) {
  const { searchPage } = await ctx.load(['searchPage']);
  const { data, wire } = ctx;
  await ctx.products();
  const page = async (options) => (await ctx.call(`searchPage(${ctx.show(options)})`, () => searchPage(ctx.client, options))) ?? {};
  const fits = (re, brand) => data.products.filter((p) => re.test(p.name) && (!brand || p.brand === brand));
  const average = (list) => list.reduce((n, p) => n + p.price, 0) / list.length;
  const counts = (list) => Object.entries(Object.groupBy(list, (p) => p.brand)).map(([brand, l]) => ({ brand, count: l.length })).sort((a, b) => b.count - a.count || (a.brand < b.brand ? -1 : 1));
  const near = (a, b) => typeof a === 'number' && Math.abs(a - b) < 0.01;

  wire.reset();
  const all = await page({ text: 'wireless' });
  t.equal(wire.requests.length, 1, 'Everything comes from one request');
  const wireless = fits(/wireless/i);
  t.equal([...(all.items ?? [])].sort(), wireless.map((p) => p.sku).sort(), 'Without a brand: all products with the word');
  t.equal(all.brands, counts(wireless), 'The brands with their counts');
  t.ok(near(all.averagePrice, average(wireless)), 'The average price of these products', `averagePrice is ${ctx.show(all.averagePrice)}, it should be ${average(wireless).toFixed(2)}.`);

  const keyboards = fits(/\b(keyboard|cable)\b/i);
  const one = await page({ text: 'keyboard cable', brand: 'Voltix' });
  const chosen = fits(/\b(keyboard|cable)\b/i, 'Voltix');
  t.equal([...(one.items ?? [])].sort(), chosen.map((p) => p.sku).sort(), 'With a brand: only its products');
  t.equal(one.total, chosen.length, 'total is about the chosen brand');
  t.equal(one.brands, counts(keyboards), 'But the other brands can still be chosen', 'The list of brands shrank to the chosen one. The choice must not limit this aggregation.');
  t.ok(near(one.averagePrice, average(chosen)), 'The average price follows the choice', `averagePrice is ${ctx.show(one.averagePrice)}. For ${chosen.length} products of Voltix it is ${average(chosen).toFixed(2)}; for all brands it would be ${average(keyboards).toFixed(2)}.`);

  const none = await page({ text: 'wireless', brand: 'Lumo' });
  t.equal([none.items, none.total, none.averagePrice], [[], 0, null], 'A brand without such a product: nothing, and no average');
  t.equal(none.brands, counts(wireless), 'And still all brands to choose from');
}
