const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function readOrder({ db, net }, id, { minVersion, waitMs } = {}) {
  const start = Date.now();
  for (;;) {
    const row = await db.get('order_list', id);
    if (minVersion === undefined) return row ?? null;
    if (row && row.version >= minVersion) return row;
    if (Date.now() - start >= waitMs) break;
    await sleep(50);
  }
  const reply = await net.request('orders', { method: 'GET', path: `/orders/${id}` });
  return reply.body;
}
