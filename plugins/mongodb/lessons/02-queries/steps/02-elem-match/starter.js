export async function bulkBuys(db, sku) {
  return db.collection('orders').countDocuments({ 'items.sku': sku, 'items.qty': { $gte: 2 } });
}
