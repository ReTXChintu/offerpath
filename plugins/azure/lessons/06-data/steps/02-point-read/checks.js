export default async function check(ctx, t) {
  const mod = await ctx.load(['getOrder', 'latestOrders']);
  if (!mod) return;
  const orders = ctx.cosmos().container('orders', { partitionKey: '/customerId', partitions: 8 });
  const HOUR = 3_600_000;
  for (let i = 0; i < 120; i++)
    await orders.items.create({ id: `o-${i}`, customerId: `c-${i % 12}`, total: 10 + i, at: new Date(Date.UTC(2026, 0, 1) + ((i * 37) % 120) * HOUR).toISOString() });
  // Ids are unique only inside a partition.
  await orders.items.create({ id: 'o-5', customerId: 'c-other', total: 1, at: '2026-01-01T00:00:00.000Z' });
  const { log } = orders.lab;
  const cost = async (fn) => {
    orders.lab.clearLog();
    const r = await ctx.attempt(fn);
    return { ...r, ru: log.reduce((n, l) => n + l.charge, 0), partitions: new Set(log.flatMap((l) => l.partitions)).size };
  };

  const one = await cost(() => mod.getOrder(orders, 'c-5', 'o-5'));
  if (!ctx.finished(t, one, 'getOrder finds an order')) return;
  t.equal([one.value?.customerId, one.value?.total], ['c-5', 15], 'getOrder finds the order of this customer');
  t.ok(one.ru <= 1, 'It costs 1 RU', `It cost ${one.ru.toFixed(1)} RU and asked ${one.partitions} partition${one.partitions === 1 ? '' : 's'}.`);
  const none = await cost(() => mod.getOrder(orders, 'c-6', 'o-5'));
  if (ctx.finished(t, none, 'null for an order that this customer doesn’t have')) t.equal(none.value, null, 'null for an order that this customer doesn’t have');

  const list = await cost(() => mod.latestOrders(orders, 'c-3', 4));
  if (!ctx.finished(t, list, 'latestOrders gives a list')) return;
  const right = orders.lab.all().filter((o) => o.customerId === 'c-3').sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 4).map((o) => o.id);
  t.equal(list.value?.map?.((o) => o.id), right, 'latestOrders gives the 4 newest, newest first');
  t.equal(list.partitions, 1, 'It asks one partition', `It asked ${list.partitions} partitions and cost ${list.ru.toFixed(1)} RU.`);
  const evil = await cost(() => mod.latestOrders(orders, "x' OR '1' = '1", 50));
  t.ok(!evil.error && evil.value?.length === 0, 'A customer id can’t change the query', evil.error ? ctx.describe(evil.error) : `The customer id "x' OR '1' = '1" returned ${evil.value?.length} orders of other customers.`);
}
