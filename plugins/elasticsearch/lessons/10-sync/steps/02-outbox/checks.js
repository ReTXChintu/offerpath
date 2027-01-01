/** The outbox table, as far as the worker needs it. */
function outbox() {
  const rows = [];
  const log = [];
  return {
    rows,
    log,
    parked: [],
    add(sku, version, product) {
      rows.push({ id: rows.length + 1, sku, version, product, state: 'pending' });
    },
    async pending() {
      return rows.filter((r) => r.state === 'pending').slice(0, 100).map(({ state: _, ...r }) => ({ ...r }));
    },
    async done(ids) {
      log.push('done');
      for (const id of [].concat(ids)) rows[id - 1].state = 'done';
    },
    async park(id, reason) {
      rows[id - 1].state = 'parked';
      this.parked.push({ id, reason });
    },
    states: () => rows.map((r) => r.state),
  };
}
export default async function check(ctx, t) {
  const { syncOnce } = await ctx.load(['syncOnce']);
  const { client, admin, wire } = ctx;
  await ctx.create('products', { mappings: { properties: { name: { type: 'text' }, price: { type: 'double' } } } });
  const get = async (id) => {
    const r = await ctx.attempt(() => admin.get({ index: 'products', id }));
    return r.error ? null : r.value._source;
  };
  const sync = (label, db) => ctx.call(label, () => syncOnce(client, db));

  const db = outbox();
  t.equal(await sync('syncOnce runs on an empty outbox', db), 0, 'Nothing to do: 0');
  t.equal(wire.requests.length, 0, 'And no request', 'An empty bulk request is an error in Elasticsearch.');

  db.add('kb-01', 1, { name: 'Keyboard', price: 90 });
  db.add('ms-01', 1, { name: 'Mouse', price: 19 });
  db.add('kb-01', 2, { name: 'Keyboard', price: 80 });
  db.add('ms-01', 2, null);
  db.add('never', 3, null);
  const n = await sync('syncOnce runs', db);
  t.equal([await get('kb-01'), await get('ms-01')], [{ name: 'Keyboard', price: 80 }, null], 'The keyboard has its new price, the mouse is gone');
  t.equal([n, db.states().filter((s) => s === 'done').length], [5, 5], 'All five rows are done', `It returned ${ctx.show(n)}, and the rows are ${db.states().join(', ')}. Deleting something that isn’t there is done as well.`);
  t.equal(wire.sent(/_bulk$/).length, 1, 'One bulk request for all of them');

  // Late and repeated events.
  db.add('kb-01', 5, { name: 'Keyboard', price: 70 });
  await sync('The next round', db);
  db.add('kb-01', 5, { name: 'Keyboard', price: 70 });
  db.add('kb-01', 4, { name: 'Keyboard', price: 75 });
  const late = await sync('A round with a late and a repeated event', db);
  t.equal((await get('kb-01'))?.price, 70, 'A late event doesn’t bring back the old price', `The price is ${(await get('kb-01'))?.price}. Event 4 came after event 5 and won.`);
  t.equal([late, db.states().includes('pending'), db.parked.length], [2, false, 0], 'Both are done: the index already knew better');

  // Some rows are refused.
  db.add('a', 1, { name: 'A', price: 1 });
  db.add('b', 1, { name: 'B', price: 2 });
  db.add('c', 1, { name: 'C', price: 'free' });
  const stop = wire.refuseItems((item) => (item.id === 'b' ? 429 : 0), 1);
  const some = await sync('A round on a busy server', db);
  stop();
  t.equal(db.states().slice(-3), ['done', 'pending', 'parked'], 'Stored: done. 429: stays. A price that is no number: put aside');
  t.equal(some, 1, 'Only the stored row counts');
  t.ok(/price/.test(db.parked[0]?.reason ?? ''), 'The parked row has the reason', `The reason is ${ctx.show(db.parked[0]?.reason)}.`);
  await sync('The round after that', db);
  t.ok((await get('b'))?.price === 2, 'The next round brings the product that was turned away');

  // Elasticsearch is down.
  db.add('d', 1, { name: 'D', price: 4 });
  const down = wire.on(/_bulk$/, { instead: () => ({ status: 503, body: { error: { type: 'cluster_block_exception', reason: 'blocked by: [SERVICE_UNAVAILABLE/2/no master];' }, status: 503 } }) });
  const failed = await ctx.attempt(() => syncOnce(client, db));
  down();
  t.ok(failed.error && db.states().at(-1) === 'pending', 'When the whole request fails, it throws, and the row stays', failed.error ? 'The row was marked as done, but the index never got it.' : 'syncOnce didn’t throw.');
}
