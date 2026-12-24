export async function restock(db, sku, qty) {
  await db.collection('products').updateOne({ sku }, { $set: { stock: qty } });
  return db.collection('products').findOne({ sku });
}
