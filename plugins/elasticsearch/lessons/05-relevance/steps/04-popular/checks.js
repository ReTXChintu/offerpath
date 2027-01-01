export default async function check(ctx, t) {
  const { search } = await ctx.load(['search']);
  const base = ctx.data.products.find((p) => p.sku === 'lt-01');
  const make = (sku, name, sold, released) => ({ ...base, sku, name, sold, released });
  await ctx.products(undefined, [
    make('a-slow', 'Folding desk lamp', 20, '2025-03-01'),
    make('a-best', 'Folding desk lamp', 900, '2025-03-01'),
    make('b-old', 'Kitchen timer', 40, '2024-05-01'),
    make('b-new', 'Kitchen timer', 40, '2026-06-20'),
    make('c-zero', 'Garden hose reel', 0, '2025-01-10'),
    make('c-other', 'Garden gloves', 50_000, '2026-06-25'),
    make('d-hose', 'Hose clip set', 800, '2026-06-25'),
    ...ctx.data.products,
  ]);
  const find = (text) => ctx.call(`search for "${text}"`, () => search(ctx.client, text, '2026-07-01'));
  const before = (list, a, b) => Array.isArray(list) && list.includes(a) && (!list.includes(b) || list.indexOf(a) < list.indexOf(b));
  const order = (list) => `The order is ${Array.isArray(list) ? list.slice(0, 6).join(', ') : ctx.show(list)}.`;

  const lamps = await find('folding desk lamp');
  t.ok(before(lamps, 'a-best', 'a-slow') && lamps.includes('a-slow'), 'Equal names: 900 sales come before 20', order(lamps));
  const timers = await find('kitchen timer');
  t.ok(before(timers, 'b-new', 'b-old') && timers.includes('b-old'), 'Equal names and sales: the newer one comes first', `${order(timers)} b-new was released in June 2026, b-old in May 2024.`);
  const hoses = await find('garden hose');
  t.ok(before(hoses, 'c-zero', 'c-other') && before(hoses, 'c-zero', 'd-hose'), 'Two words beat one, also without a single sale', `${order(hoses)} "Garden hose reel" fits both words. "Garden gloves" sold 50,000 times and fits only one.`);
  t.ok(Array.isArray(hoses) && ['c-other', 'd-hose'].every((x) => hoses.includes(x)), 'One word is still enough to be found', order(hoses));
  const mice = await find('wireless mouse');
  t.equal(mice[0], 'ms-01', 'In the real shop, "wireless mouse" still has the wireless mouse first');
  const scored = ctx.wire.sent(/_search$/).at(-1)?.response?.hits?.hits ?? [];
  t.ok(scored.every((h) => h._score > 0), 'Nothing has a score of 0', `${scored.find((h) => !(h._score > 0))?._id} has a score of 0.`);
}
