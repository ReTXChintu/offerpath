export default async function check(ctx, t) {
  const { colourBoxes } = await ctx.load(['colourBoxes']);
  const v = (color, size, price) => ({ color, size, price });
  const shirts = [
    { id: '1', name: 'Plain shirt', variants: [v('red', 'S', 15), v('blue', 'L', 19)] },
    { id: '2', name: 'Warm shirt', variants: [v('red', 'L', 39), v('red', 'M', 35), v('red', 'S', 33), v('red', 'XL', 41)] },
    { id: '3', name: 'Sports shirt', variants: [v('green', 'L', 25), v('blue', 'S', 24), v('blue', 'M', 24)] },
    { id: '4', name: 'Linen shirt', variants: [v('blue', 'L', 29), v('white', 'L', 29)] },
    { id: '5', name: 'Shirt without variants', variants: [] },
  ];
  await ctx.create('shirts', { mappings: { properties: { id: { type: 'keyword' }, name: { type: 'text' }, variants: { type: 'nested', properties: { color: { type: 'keyword' }, size: { type: 'keyword' }, price: { type: 'integer' } } } } } }, shirts);
  const got = await ctx.call('colourBoxes runs', () => colourBoxes(ctx.client));
  if (!t.ok(Array.isArray(got) && got.length > 0, 'There are boxes', `It returned ${ctx.show(got)}. A normal aggregation doesn't see the fields of nested objects.`)) return;
  const by = Object.fromEntries(got.map((b) => [b.color, b]));
  t.equal(Object.keys(by).sort(), ['blue', 'green', 'red', 'white'], 'One box for each colour');
  t.equal(by.red?.shirts, 2, 'Red: 2 shirts, although there are 5 red variants', `It says ${ctx.show(by.red?.shirts)}. The warm shirt alone has four red variants, but it is one shirt.`);
  t.equal(by.blue?.shirts, 3, 'Blue: 3 shirts');
  t.equal(got.map((b) => b.from), got.map((b) => ({ blue: 19, green: 25, red: 15, white: 29 })[b.color]), 'The lowest price of each colour', 'The price must be one of a variant in this colour, not of the whole shirt.');
  t.equal(got.map((b) => b.color), ['blue', 'red', 'green', 'white'], 'Most shirts first, then the alphabet', `The order is ${got.map((b) => b.color).join(', ')}. Red has the most variants, but blue has the most shirts.`);
}
