export default async function check(ctx, t) {
  const mod = await ctx.load(['applyEvent', 'listOrders']);
  if (!mod) return;
  const changed = (orderId, version, status, total = 100) => ({ type: 'order.changed', orderId, version, data: { status, total } });
  const deleted = (orderId, version) => ({ type: 'order.deleted', orderId, version });
  const history = [
    changed('o1', 1, 'placed'),
    changed('o2', 1, 'placed', 40),
    changed('o1', 2, 'paid'),
    changed('o1', 3, 'shipped'),
    changed('o3', 1, 'placed', 7),
    deleted('o2', 2),
  ];
  const want = [{ id: 'o1', status: 'shipped', total: 100 }, { id: 'o3', status: 'placed', total: 7 }];
  /** Builds a fresh read model from these events; null after a red line. */
  async function build(events, label, atOnce = false) {
    const { db } = ctx.world();
    const apply = (e) => mod.applyEvent({ db }, e);
    const work = atOnce ? Promise.all(events.map(apply)) : (async () => { for (const e of events) await apply(e); })();
    if (!ctx.finished(t, await ctx.until(work), label)) return null;
    const r = await ctx.until(mod.listOrders({ db }));
    return r.value && [...r.value].sort((a, b) => (a.id < b.id ? -1 : 1));
  }
  const test = async (label, events, atOnce, why) => {
    const list = await build(events, label, atOnce);
    if (list) t.equal(list, want, label, `The list is ${ctx.show(list)}. ${why}`);
    return list;
  };

  if (!(await test('Events in the right order', history, false, 'Expected o1 shipped and o3 placed; o2 is deleted.'))) return;
  await test('Every event twice', history.flatMap((e) => [e, e]), false, 'A repeat must change nothing.');
  await test('The first events come again at the end (a replay)', [...history, history[0], history[2]], false, 'An old event has overwritten a newer state.');
  await test('An old event after the delete does not bring the order back', [...history, history[1]], false, 'o2 was deleted with version 2; version 1 came later. What do you still know about a deleted order?');
  await test('All events in reverse order', [...history].reverse(), false, 'Only the version says which event is newer, not the time it arrives.');
  await test('All events at the same moment', [...history].reverse(), true, 'Two events read the same old row, and the older one was written last. Do the reading and the writing in one transaction.');
}
