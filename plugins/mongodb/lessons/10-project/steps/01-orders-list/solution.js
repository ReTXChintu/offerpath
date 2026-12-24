export async function setupOrders(db) {
  await db.collection('orders').createIndex({ city: 1, createdAt: -1, _id: -1 });
}

export async function listOrders(db, { city, after, size }) {
  const filter = { city };
  if (after) {
    filter.$or = [
      { createdAt: { $lt: after.createdAt } },
      { createdAt: after.createdAt, _id: { $lt: after._id } },
    ];
  }
  const items = await db
    .collection('orders')
    .find(filter, { projection: { total: 1, status: 1, createdAt: 1 } })
    .sort({ createdAt: -1, _id: -1 })
    .limit(size)
    .toArray();
  const last = items[items.length - 1];
  return { items, next: items.length === size ? { createdAt: last.createdAt, _id: last._id } : null };
}
