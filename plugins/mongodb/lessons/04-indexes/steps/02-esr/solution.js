export async function createOrderIndex(db) {
  await db.collection('orders').createIndex({ status: 1, createdAt: -1, total: 1 });
}
