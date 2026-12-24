export async function bulkBuys(db, sku) {
  return db
    .collection('orders')
    .countDocuments({ items: { $elemMatch: { sku, qty: { $gte: 2 } } } });
}
