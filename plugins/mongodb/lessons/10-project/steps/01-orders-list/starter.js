export async function setupOrders(db) {
  await db.collection('orders').createIndex({ createdAt: -1 });
}

export async function listOrders(db, { city, after, size }) {
  const page = after ? after.page + 1 : 0;
  const items = await db
    .collection('orders')
    .find({ city })
    .sort({ createdAt: -1 })
    .skip(page * size)
    .limit(size)
    .toArray();
  return { items, next: items.length === size ? { page } : null };
}
