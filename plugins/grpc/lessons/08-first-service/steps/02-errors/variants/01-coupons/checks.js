export default async function check(ctx, t) {
  const mod = await ctx.load(['createHandlers']);
  if (!mod) return;
  const coupons = Object.fromEntries([['TEN', 1, 3, false], ['OLD', 0, 3, true], ['FULL', 3, 3, false], ['BOTH', 3, 3, true]].map(([code, uses, limit, expired]) => [code, { code, uses, limit, expired }]));
  const redeemed = [];
  let broken = null;
  const store = {
    async find(code) {
      if (broken) throw broken;
      return coupons[code] ?? null;
    },
    async redeem(code) {
      redeemed.push(code);
      return { ...coupons[code], uses: coupons[code].uses + 1 };
    },
  };
  const { port } = await ctx.rpc({ 'shop.v1.Coupons': mod.createHandlers(store) });
  const client = await ctx.client('shop.v1.Coupons', port);
  const ask = async (method, code) => {
    const r = (await ctx.until(client.call(method, { code }, { deadlineMs: 2000 }))).value;
    return r.error ? r.error.code : r.value.uses;
  };
  const both = async (code) => [await ask('GetCoupon', code), await ask('RedeemCoupon', code)];

  t.equal([await both('TEN'), redeemed], [[1, 2], ['TEN']], 'A good coupon: reading shows 1 use, redeeming makes it 2');
  t.equal(await both(''), ['INVALID_ARGUMENT', 'INVALID_ARGUMENT'], 'No code: INVALID_ARGUMENT');
  t.equal(await both('NOPE'), ['NOT_FOUND', 'NOT_FOUND'], 'An unknown code: NOT_FOUND');
  t.equal(await both('OLD'), [0, 'FAILED_PRECONDITION'], 'An expired one can be read, but not redeemed: FAILED_PRECONDITION');
  t.equal(await both('FULL'), [3, 'RESOURCE_EXHAUSTED'], 'A used-up one: RESOURCE_EXHAUSTED');
  t.equal(await ask('RedeemCoupon', 'BOTH'), 'FAILED_PRECONDITION', 'Expired and used up: FAILED_PRECONDITION');
  t.equal(redeemed, ['TEN'], 'None of these was redeemed');
  broken = Object.assign(new Error('SELECT * FROM coupons: timeout'), { code: 5 });
  const r = (await ctx.until(client.call('GetCoupon', { code: 'TEN' }, { deadlineMs: 2000 }))).value;
  t.equal([r.error?.code, r.error?.details], ['INTERNAL', 'Something went wrong.'], 'The store fails with a code of its own: INTERNAL, without its text');
  t.ok(ctx.logs().some((l) => l.includes('SELECT')), 'The real reason is in your log');
}
