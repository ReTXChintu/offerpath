export async function readOrder({ db, net }, id, { minVersion, waitMs } = {}) {
  const row = await db.get('order_list', id);
  return row ?? null;
}
