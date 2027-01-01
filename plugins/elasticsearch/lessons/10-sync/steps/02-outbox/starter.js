export async function syncOnce(client, db) {
  const rows = await db.pending();
  await db.done(rows.map((row) => row.id));

  await client.bulk({
    operations: rows.flatMap((row) => [
      { index: { _index: 'products', _id: row.sku } },
      row.product,
    ]),
  });
  return rows.length;
}
