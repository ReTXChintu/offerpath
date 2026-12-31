// One checkout with switches: all protections on is correct, one off is a bug to catch.
const build = ({ optional = true, recommendMs = 1000, retries = 2, sameKey = true, payMs = 800 }) =>
  async function checkout({ net }, { orderId, total }) {
    const ask = (service, request, ms) => net.request(service, request, ms ? { signal: AbortSignal.timeout(ms) } : {});
    const pay = async () => {
      for (let attempt = 0; ; attempt++) {
        const key = sameKey ? orderId : `${orderId}-${attempt}`;
        try {
          return await ask('payments', { headers: { 'idempotency-key': key }, body: { orderId, total } }, payMs);
        } catch (error) {
          if (attempt >= retries) throw error;
        }
      }
    };
    await pay();
    const list = ask('recommendations', { body: { orderId } }, recommendMs).then((r) => r.body);
    return { status: 201, recommendations: await (optional ? list.catch(() => []) : list) };
  };

export default async function check(ctx, t) {
  const mod = await ctx.load(['tests']);
  if (!mod) return;
  const names = Object.keys(mod.tests);
  /** Which tests fail against this checkout: `{ name: message }`. */
  async function run(switches) {
    const failed = {};
    for (const name of names) {
      const { net } = ctx.world();
      const charges = [];
      const keys = new Set();
      net.register('payments', async ({ headers, body }) => {
        const key = headers['idempotency-key'];
        if (!keys.has(key)) charges.push({ ...body, key });
        keys.add(key);
        return { body: { ok: true } };
      });
      net.register('recommendations', async () => ({ body: ['cap', 'pen'] }));
      const checkout = async (cart) => {
        const start = ctx.clock.now();
        const outcome = await build(switches)({ net }, cart).then((reply) => ({ reply }), (error) => ({ error }));
        return { ...outcome, seconds: (ctx.clock.now() - start) / 1000 };
      };
      const r = await ctx.until(mod.tests[name]({ net, charges, checkout }));
      if (r.stuck) failed[name] = 'it never finished';
      else if (r.error) failed[name] = String(r.error.message).split('\n')[0];
    }
    return failed;
  }

  for (const [label, switches] of [
    ['All your tests pass on a correct checkout', {}],
    ['They pass on another correct one too, with other timeouts', { recommendMs: 1500, payMs: 1200, retries: 1 }],
  ]) {
    const [first] = Object.entries(await run(switches));
    t.ok(!first, label, first && `"${first[0]}" fails: ${first[1]}. Test the promise, not how it is kept.`);
  }
  const bugs = [
    ['A checkout that fails when recommendations is down is caught', { optional: false }],
    ['A checkout without a timeout for recommendations is caught', { recommendMs: 0 }],
    ['A checkout with a timeout that is too long (10 s) is caught', { recommendMs: 10_000 }],
    ['A checkout that charges twice after a lost reply is caught', { sameKey: false }],
    ['A checkout that never retries a payment is caught', { retries: 0 }],
  ];
  for (const [label, switches] of bugs)
    t.ok(Object.keys(await run(switches)).length > 0, label, 'All your tests pass on this broken checkout. Which promise does it break, and which test should notice?');
}
