import { createServer } from 'node:http';

export default async function check(ctx, t) {
  const mod = await ctx.load(['createSocketServer']);
  if (!mod) return;
  const handlers = {
    'order.get': async ({ orderId }) => {
      await new Promise((resolve) => setTimeout(resolve, orderId === 'slow' ? 500 : 5));
      return { orderId, status: 'on its way' };
    },
    'order.cancel': async () => {
      throw new Error('connect ECONNREFUSED 10.0.3.7:5432');
    },
    broken: () => {
      throw new Error('thrown at once');
    },
  };
  const server = createServer();
  mod.createSocketServer(server, handlers);
  const port = await ctx.listen(server);
  const a = await ctx.ws(port, { name: 'a' });
  const b = await ctx.ws(port, { name: 'b' });
  if (!a.open) return t.fail('A client can connect', `The connection failed: ${a.error?.message ?? a.status}`);
  /** Sends, waits a moment, returns what came. */
  const say = async (client, ...messages) => {
    client.fresh();
    for (const m of messages) client.send(m);
    await ctx.advance(50);
    return client.fresh();
  };

  t.equal(await say(a, { id: 1, type: 'order.get', data: { orderId: 'o1' } }), [{ id: 1, result: { orderId: 'o1', status: 'on its way' } }], 'The result comes back with the id of the question');
  a.fresh();
  a.send({ id: 2, type: 'order.get', data: { orderId: 'slow' } });
  a.send({ id: 3, type: 'order.get', data: { orderId: 'o3' } });
  await ctx.advance(1000);
  t.equal(a.fresh().map((m) => [m.id, m.result?.orderId]), [[3, 'o3'], [2, 'slow']], 'A slow question doesn’t hold up the next one');

  const bad = [];
  for (const text of ['{ "id": 4, ', 'null', '[1, 2]', '"order.get"']) bad.push((await say(a, text))[0]);
  t.equal(bad, Array(4).fill({ error: 'BAD_MESSAGE' }), 'Broken JSON, null, a list and a plain string are BAD_MESSAGE', `For {"id": 4, / null / [1, 2] / "order.get" the answers were ${ctx.show(bad)}.`);
  const unknown = [];
  for (const type of ['order.fly', 'toString', undefined]) unknown.push((await say(a, { id: 5, type }))[0]);
  t.equal(unknown, Array(3).fill({ id: 5, error: 'UNKNOWN_TYPE' }), 'A type nobody wrote a handler for is UNKNOWN_TYPE', `For "order.fly", "toString" and no type at all the answers were ${ctx.show(unknown)}.`);
  const failed = [...(await say(a, { id: 6, type: 'order.cancel' })), ...(await say(a, { id: 7, type: 'broken' }))];
  t.equal(failed, [{ id: 6, error: 'FAILED' }, { id: 7, error: 'FAILED' }], 'A handler throws: FAILED, without the internal reason');
  t.ok(ctx.logs().some((l) => l.includes('ECONNREFUSED')), 'The reason is in your log', 'The operator has to find out why it failed: write the error to console.error.');
  t.ok(a.open, 'The connection is still open after all of that', `It was closed with ${a.close?.code}.`);

  await say(a, Buffer.from([1, 2, 3]));
  t.equal(a.close?.code, 1003, 'A binary message closes the connection with 1003');
  const big = await ctx.ws(port, { name: 'big' });
  const fine = await say(big, { id: 8, type: 'order.get', data: { orderId: 'x'.repeat(16_000) } });
  t.ok(fine[0]?.id === 8, 'A message just below 16 KB is answered', big.close ? `The connection was closed with ${big.close.code}.` : undefined);
  await say(big, { id: 9, type: 'order.get', data: { orderId: 'x'.repeat(17_000) } });
  t.equal(big.close?.code, 1009, 'A bigger one closes the connection with 1009');
  t.equal(await say(b, { id: 10, type: 'order.get', data: { orderId: 'o10' } }), [{ id: 10, result: { orderId: 'o10', status: 'on its way' } }], 'The other client noticed nothing');
}
