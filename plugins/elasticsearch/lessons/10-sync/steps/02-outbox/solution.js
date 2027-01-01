export async function syncOnce(client, db) {
  const rows = await db.pending();
  if (!rows.length) return 0;

  const res = await client.bulk({
    operations: rows.flatMap((row) => {
      const meta = { _index: 'products', _id: row.sku, version: row.version, version_type: 'external' };
      return row.product ? [{ index: meta }, row.product] : [{ delete: meta }];
    }),
  });

  const done = [];
  for (const [i, entry] of res.items.entries()) {
    const item = entry.index ?? entry.delete;
    const row = rows[i];
    if (!item.error || item.status === 404 || item.status === 409) done.push(row.id);
    else if (item.status !== 429 && item.status < 500) await db.park(row.id, item.error.reason);
  }
  if (done.length) await db.done(done);
  return done.length;
}
