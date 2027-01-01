import { createHmac } from 'node:crypto';

export default async function check(ctx, t) {
  const mod = await ctx.load(['verifyWebhook']);
  if (!mod) return;
  const secret = 'made-up-webhook-secret';
  const body = '{ "event": "paid",  "amount": 12.50 }';
  const call = ({ text = body, signed = text, at = ctx.clock.seconds(), signedAt = at, key = secret } = {}) => ({
    body: text,
    headers: { 'x-timestamp': String(at), 'x-signature': createHmac('sha256', key).update(`${signedAt}.${signed}`).digest('hex') },
  });
  const run = async (request) => {
    const r = await ctx.attempt(() => mod.verifyWebhook(request, secret));
    return r.error ? 'refused' : r.value;
  };
  const right = await ctx.attempt(() => mod.verifyWebhook(call(), secret));
  t.equal(right.error ? ctx.describe(right.error) : right.value, { event: 'paid', amount: 12.5 }, 'A signed call is accepted, whatever spaces its JSON has', 'Sign the raw text. Parsing and writing it again changes the bytes.');
  t.equal(await run(call({ text: '{"event":"paid","amount":9999}', signed: body })), 'refused', 'A changed body is refused');
  t.equal(await run(call({ key: 'another secret' })), 'refused', 'Another secret is refused');
  const bare = call();
  t.equal([await run({ body, headers: { 'x-timestamp': bare.headers['x-timestamp'] } }), await run({ body, headers: {} })], ['refused', 'refused'], 'A call without a signature is refused');
  t.equal(await run({ ...bare, headers: { ...bare.headers, 'x-signature': 'abc' } }), 'refused', 'A signature of another length is refused');
  const recorded = call();
  ctx.clock.advance(4 * 60_000);
  t.ok((await run(recorded)) !== 'refused', 'A call that took 4 minutes still counts');
  ctx.clock.advance(2 * 60_000);
  t.equal(await run(recorded), 'refused', 'A recorded call, sent again after 6 minutes, is refused');
  t.equal(await run(call({ at: ctx.clock.seconds(), signedAt: ctx.clock.seconds() - 360 })), 'refused', 'A new timestamp on an old signature is refused', 'The timestamp must be part of what is signed.');
}
