export default async function check(ctx, t) {
  const { search } = await ctx.load(['search']);
  const [lamp] = ctx.data.products.filter((p) => p.sku === 'lt-01');
  const twins = [
    { ...lamp, sku: 'fr-01', name: 'Footrest', description: 'Two heights and a soft surface.' },
    { ...lamp, sku: 'fr-02', name: 'Footrest', description: 'A footrest made of wood, for people with short legs.' },
  ];
  const all = [...twins, ...ctx.data.products];
  await ctx.products(undefined, all);
  const name = (sku) => all.find((p) => p.sku === sku)?.name;
  for (const word of ['cable', 'keyboard', 'laptop', 'mouse', 'light']) {
    const got = await ctx.call(`search for "${word}"`, () => search(ctx.client, word));
    const has = new RegExp(`\\b${word}`, 'i');
    const wanted = all.filter((p) => has.test(p.name) || has.test(p.description)).length;
    const list = Array.isArray(got) ? got : [];
    const firstOther = list.findIndex((sku) => !has.test(name(sku)));
    const lastName = list.findLastIndex((sku) => has.test(name(sku)));
    t.ok(list.length >= Math.min(20, wanted) && (firstOther < 0 || lastName < firstOther), `"${word}": names first, then descriptions`, list.length < wanted ? `It found only ${list.length} of ${wanted} products.` : `"${name(list[firstOther])}" only has the word in its description, but comes before "${name(list[lastName])}".`);
  }
  const pair = await search(ctx.client, 'footrest');
  t.equal(pair, ['fr-02', 'fr-01'], 'The same name twice: the one with the word in the description too comes first', 'Both footrests have the same name. fr-02 also has the word in its description and should be first.');
}
