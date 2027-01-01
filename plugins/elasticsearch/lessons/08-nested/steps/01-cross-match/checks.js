export default async function check(ctx, t) {
  const { createShirts, findShirts } = await ctx.load(['createShirts', 'findShirts']);
  await ctx.call('createShirts runs', () => createShirts(ctx.client));
  const v = (color, size, price, stock) => ({ color, size, price, stock });
  await ctx.call('Shirts can be saved', () => ctx.fill('shirts', [
    { id: '1', name: 'Plain shirt', variants: [v('red', 'S', 15, 3), v('blue', 'L', 19, 4)] },
    { id: '2', name: 'Warm shirt', variants: [v('red', 'L', 39, 2), v('red', 'M', 35, 2)] },
    { id: '3', name: 'Sports shirt', variants: [v('red', 'L', 25, 0), v('green', 'L', 25, 9)] },
    { id: '4', name: 'Linen shirt', variants: [v('red', 'L', 29, 1)] },
    { id: '5', name: 'Shirt without variants', variants: [] },
  ].map(({ id, ...d }) => ({ ...d, id }))));
  const find = async (color, size, maxPrice) => {
    const r = await ctx.call(`findShirts: ${color}, ${size}, up to ${maxPrice}`, () => findShirts(ctx.client, { color, size, maxPrice }));
    return Array.isArray(r) ? [...r].sort() : r;
  };
  t.equal(await find('red', 'L', 50), ['Linen shirt', 'Warm shirt'], 'Red in L, in stock, up to 50', 'A shirt with a red variant and another one in L is not a red shirt in L. And the red one in L of the sports shirt is sold out.');
  t.equal(await find('red', 'L', 30), ['Linen shirt'], 'The price belongs to the same variant');
  t.equal(await find('blue', 'L', 19), ['Plain shirt'], 'Blue in L finds the plain shirt');
  t.equal(await find('blue', 'S', 100), [], 'Blue in S does not exist');
  const named = await ctx.attempt(() => ctx.admin.search({ index: 'shirts', query: { match: { name: 'linen' } } }));
  t.ok(named.value && ctx.ids(named.value).join() === '4', 'name can still be searched for a word', named.message ?? 'A search for "linen" in name found nothing.');
}
