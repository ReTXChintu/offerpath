import { EventEmitter } from 'node:events';

export default async function check(ctx, t) {
  const mod = await ctx.load(['createHandlers']);
  if (!mod) return;
  const orders = { o1: 'COOKING', o2: 'DELIVERED', o3: 'COOKING' };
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
  const states = (view) => view.data().map((o) => o.status);

  const a = client.open('WatchOrder', { id: 'o1' });
  await ctx.advance(10);
  t.equal(a.data(), [{ id: 'o1', status: 'COOKING' }], 'The order as it is now comes first');
  await change('o3', 'ON_THE_WAY');
  await change('o1', 'ON_THE_WAY');
  t.equal(states(a), ['COOKING', 'ON_THE_WAY'], 'Each change of this order follows, and nothing about other orders');
  t.equal(a.status, null, 'The stream stays open');
  await change('o1', 'DELIVERED');
  t.equal([states(a).at(-1), a.status?.code], ['DELIVERED', 'OK'], 'After DELIVERED the stream ends with OK', a.status ? `It ended with ${a.status.code}: ${a.status.details}` : 'The client still waits for more, and there will be nothing more.');
  t.equal(listeners(), 0, 'And its listener is gone');

  const done = client.open('WatchOrder', { id: 'o2' });
  await ctx.advance(10);
  t.equal([states(done), done.status?.code], [['DELIVERED'], 'OK'], 'An order that is delivered already: one message, then the end');
  const none = client.open('WatchOrder', { id: 'o9' });
  await ctx.advance(10);
  t.equal([none.data(), none.status?.code], [[], 'NOT_FOUND'], 'No such order: NOT_FOUND and no message', none.status ? `It ended with ${none.status.code}: ${none.status.details}` : 'The stream never ended.');

  const left = client.open('WatchOrder', { id: 'o3' });
  const short = client.open('WatchOrder', { id: 'o3' }, { deadlineMs: 5000 });
  const phone = await ctx.line(port);
  const remote = await ctx.client('shop.v1.Orders', phone.port);
  const lost = remote.open('WatchOrder', { id: 'o3' });
  await ctx.advance(100);
  const before = listeners();
  left.cancel();
  await ctx.advance(10);
  t.ok(before === 3 && listeners() === 2, 'A client cancels: its listener is gone', `${listeners()} of ${before} listeners are left.`);
  await ctx.advance(6000);
  t.ok(short.status?.code === 'DEADLINE_EXCEEDED' && listeners() === 1, 'A deadline passes: the same', `${listeners()} listeners are left, 1 client is still watching.`);
  phone.down();
  await ctx.advance(100);
  t.ok(lost.status !== null && listeners() === 0, 'A connection breaks: the same', `${listeners()} listener(s) are left, and nobody is watching any more. Each one keeps its call in memory.`);
  await change('o3', 'DELIVERED');
}
