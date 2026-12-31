export default async function check(ctx, t) {
  const mod = await ctx.load(['charge']);
  if (!mod) return;
  const { db } = ctx.world();
  const charged = [];
  let broken = false;
  const provider = {
    async charge(body, key) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      if (broken) throw new Error('The provider is not reachable');
      charged.push({ ...body, key });
      return { chargeId: `ch_${charged.length}` };
    },
  };
  const pay = (key, orderId, amount) => mod.charge({ db, provider }, { key, body: { orderId, amount } });

  const first = await ctx.until(pay('k1', 'o1', 500));
  if (!ctx.finished(t, first, 'The first request is charged')) return;
  t.equal(first.value, { status: 201, body: { chargeId: 'ch_1' } }, 'The first request is charged');
  const repeat = await ctx.until(pay('k1', 'o1', 500));
  t.equal([repeat.value, charged.length], [first.value, 1], 'A repeat gets the same reply, and the card is charged once');

  const both = await ctx.until(Promise.all([pay('k2', 'o2', 80), pay('k2', 'o2', 80)]));
  const times = charged.filter((c) => c.orderId === 'o2').length;
  t.equal(times, 1, 'Two equal requests at the same moment: still one charge',
    `The card was charged ${times} times. Both requests looked for the key before either had saved it. Claim the key with the insert, before the work.`);
  t.equal(both.value?.map((r) => r?.status).sort(), [201, 409], 'The second one hears 409, in progress', both.error ? `One rejected: ${ctx.describe(both.error)}` : undefined);

  const other = await ctx.until(pay('k1', 'o1', 9999));
  t.equal([other.value?.status, charged.length], [422, 2], 'The same key with another amount: 422, and no charge',
    'It answered as if all was well, but nobody charged 9999. The client must learn about its mistake.');

  broken = true;
  const failed = await ctx.until(pay('k3', 'o3', 70));
  t.equal(failed.error?.message, 'The provider is not reachable', 'If the provider fails, the error goes through');
  broken = false;
  const later = await ctx.until(pay('k3', 'o3', 70));
  t.equal(later.value?.status, 201, 'The retry with the same key then works', `It got ${ctx.show(later.value ?? later.error?.message)}. A failed attempt must free its key.`);
  t.equal(charged.map((c) => c.key), ['k1', 'k2', 'k3'], 'The provider gets the key too');
}
