import { EventEmitter } from 'node:events';

export default async function check(ctx, t) {
  const mod = await ctx.load(['createHandlers']);
  if (!mod) return;
  const orders = { o1: 'COOKING', o2: 'COOKING', o3: 'DELIVERED', o4: 'COOKING' };
  const store = { get: (id) => (orders[id] ? { id, status: orders[id] } : undefined) };
  const updates = new EventEmitter();
  const change = async (id, status) => {
    orders[id] = status;
    updates.emit(id, { id, status });
    await ctx.advance(10);
  };
  const listeners = () => updates.eventNames().reduce((n, id) => n + updates.listenerCount(id), 0);
  const { port } = await ctx.rpc({ 'shop.v1.Orders': mod.createHandlers({ store, updates }) });
  const client = await ctx.client('shop.v1.Orders', port);
  const start = () => {
    const call = client.open('FollowOrders');
    let seen = 0;
    return Object.assign(call, {
      /** Sends one message and returns what came since. */
      say: async (message) => {
        if (message) call.write(message);
        await ctx.advance(10);
        const fresh = call.data().slice(seen).map((m) => (m.order ? `${m.order.id} ${m.order.status}` : `problem ${m.problem?.id}`));
        seen = call.messages.length;
        return fresh;
      },
    });
  };
  const ended = (call) => (call.status ? `It ended with ${call.status.code}: ${call.status.details}` : 'It is still open.');

  const a = start();
  t.equal([await a.say({ follow: 'o1' }), await a.say({ follow: 'o2' })], [['o1 COOKING'], ['o2 COOKING']], 'Following an order sends it as it is now; a second one goes over the same stream');
  await change('o1', 'ON_THE_WAY');
  await change('o4', 'ON_THE_WAY');
  t.equal(await a.say(), ['o1 ON_THE_WAY'], 'Changes of the followed orders come, and no others');
  t.equal(await a.say({ follow: 'o99' }), ['problem o99'], 'An order that doesn’t exist is a message with a problem');
  t.ok(a.status === null, 'And the stream goes on', `${ended(a)} The two other orders are lost with it.`);
  await a.say({ follow: 'o1' });
  await change('o1', 'COOKING');
  t.equal((await a.say()).filter((m) => m === 'o1 COOKING').length, 1, 'Following the same order again: each change still comes once');
  await a.say({ unfollow: 'o1' });
  await a.say({ unfollow: 'o77' });
  await change('o1', 'ON_THE_WAY');
  t.equal(await a.say(), [], 'After an unfollow nothing comes any more');

  await a.say({ follow: 'o1' });
  a.end();
  await a.say();
  t.ok(a.status === null, 'The client half-closes: it still follows two orders, so the stream stays open', ended(a));
  await change('o2', 'DELIVERED');
  await change('o1', 'DELIVERED');
  t.equal([await a.say(), a.status?.code], [['o2 DELIVERED', 'o1 DELIVERED'], 'OK'], 'Both are delivered: the client hears it, and the stream ends with OK', ended(a));

  const b = start();
  t.equal(await b.say({ follow: 'o3' }), ['o3 DELIVERED'], 'An order that is delivered already is sent once');
  t.equal(listeners(), 0, 'And it isn’t followed', `${listeners()} listener(s) are there for orders that will never change.`);
  b.end();
  await b.say();
  t.equal(b.status?.code, 'OK', 'A half-close while nothing is followed: the stream ends at once', ended(b));

  const c = start();
  await c.say({ follow: 'o4' });
  const before = listeners();
  c.cancel();
  await ctx.advance(10);
  t.ok(before === 1 && listeners() === 0, 'The client cancels: no listener is left', `${listeners()} of ${before} listener(s) are left.`);
  await change('o4', 'DELIVERED');
}
