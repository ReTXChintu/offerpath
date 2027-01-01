export default async function check(ctx, t) {
  const { search } = await ctx.load(['search']);
  const extra = [
    { ...ctx.data.products[8], sku: 'bg-01', name: 'Stand, laptop' },
    { ...ctx.data.products[8], sku: 'bg-02', name: 'Adjustable laptop stand for very tall people who work standing up' },
    { ...ctx.data.products[8], sku: 'bg-03', name: 'House for a mouse' },
  ];
  await ctx.products(undefined, [...extra, ...ctx.data.products]);
  const find = async (text) => {
    const r = await ctx.call(`search for "${text}"`, () => search(ctx.client, text));
    return Array.isArray(r) ? r : [];
  };
  t.equal((await find('wireles keybord')).sort(), ['kb-02', 'kb-03'], '"wireles keybord" finds the wireless keyboards');
  t.equal(await find('headphnoes noise'), ['hp-01'], 'Two swapped letters are forgiven');
  t.equal(await find('wireless chair'), [], 'All words must still be found');
  t.equal(await find('us cable'), [], 'Very short words are not forgiven: "us" is not "usb"');
  const stands = await find('laptop stand');
  t.equal([...stands].sort(), ['bg-01', 'bg-02', 'st-01', 'st-02'], '"laptop stand" finds all four stands');
  t.ok(stands.at(-1) === 'bg-01', 'The exact phrase comes first', `The order is ${stands.join(', ')}. In bg-01 the words are turned around ("Stand, laptop"), so it should be the last one, although its name is short.`);
}
