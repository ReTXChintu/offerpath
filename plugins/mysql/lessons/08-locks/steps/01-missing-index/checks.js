export const tables = ['orders'];
const CANCEL = "UPDATE orders SET status = 'cancelled' WHERE customer_id = 42 AND status = 'pending'";
export default async function check(ctx, t) {
  await ctx.run();
  const [pending] = await ctx.q("SELECT id, customer_id FROM orders WHERE status = 'pending' AND customer_id > 1000 ORDER BY id LIMIT 1");
  const [paid] = await ctx.q("SELECT id, customer_id FROM orders WHERE status = 'paid' AND customer_id > 1000 ORDER BY id LIMIT 1");
  const support = await ctx.session('support');
  await support.q('START TRANSACTION');
  const cancel = await support.attempt(CANCEL);
  if (!t.ok(!cancel.error, 'The cancellation runs', cancel.message)) return;
  const [{ locks }] = await ctx.q("SELECT COUNT(*) AS locks FROM performance_schema.data_locks WHERE LOCK_TYPE = 'RECORD' AND OBJECT_SCHEMA = ?", [ctx.database]);
  for (const [what, order] of [['paid', paid], ['pending', pending]]) {
    const other = await ctx.session(`other ${what}`);
    const task = other.start(`UPDATE orders SET total = total + 1 WHERE id = ${order.id}`);
    const waits = await ctx.blocked(task);
    t.ok(!waits, `Another customer’s ${what} order can be changed meanwhile`, `Changing order ${order.id} of customer ${order.customer_id} has to wait: the cancellation holds ${locks} index entries locked.`);
    if (!waits) await task.promise;
  }
  t.info('Locked index entries', `${locks}`);
  await support.q('ROLLBACK');
}
