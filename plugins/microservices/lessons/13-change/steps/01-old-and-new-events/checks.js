export default async function check(ctx, t) {
  const mod = await ctx.load(['createConsumer']);
  if (!mod) return;
  const got = [];
  const handle = mod.createConsumer({ onOrderPlaced: async (order) => void got.push(order) });
  const read = async (event) => {
    got.length = 0;
    const r = await ctx.until(handle(event));
    return r.error ? `it threw: ${r.error.message}` : got.length === 1 ? got[0] : got;
  };
  const type = 'order.placed';
  const inr = (orderId, value) => ({ orderId, total: { value, currency: 'INR' } });

  t.equal(await read({ type, version: 3, orderId: 'o3', total: { value: 1200, currency: 'EUR' } }), { orderId: 'o3', total: { value: 1200, currency: 'EUR' } }, 'Version 3 is passed on');
  t.equal(await read({ type, version: 2, orderId: 'o2', amountInPaise: 49950 }), inr('o2', 49950), 'Version 2: amountInPaise becomes the total, in INR');
  t.equal(await read({ type, orderId: 'o1', amount: 499.5 }), inr('o1', 49950), 'The oldest, without a version: 499.5 rupees are 49950 paise');
  t.equal(await read({ type, orderId: 'o1', amount: 19.99 }), inr('o1', 1999), '19.99 rupees are exactly 1999 paise', `It gave ${ctx.show(got[0]?.total?.value)}. Floating-point numbers are not exact.`);
  t.equal(await read({ type, version: 3, orderId: 'o4', total: { value: 5, currency: 'INR', tax: 1 }, coupon: 'NEW' }), inr('o4', 5), 'Unknown extra fields are left out');
  t.equal([await read({ type: 'order.archived', orderId: 'o5' }), await read({ type: 'gift.wrapped', version: 9 })], [[], []], 'Unknown event types are ignored, without an error');
  got.length = 0;
  const newer = await ctx.until(handle({ type, version: 4, orderId: 'o6', money: '12 INR' }));
  t.ok(newer.error instanceof Error && !got.length, 'Version 4 throws, so that it can wait in the dead-letter topic', 'It was handled as if it were understood. A guess about money is worse than a stop.');
}
