export async function restock(db, sku, qty) {
  return db
    .collection('products')
    .findOneAndUpdate(
      { sku },
      { $inc: { stock: qty }, $set: { restockedAt: new Date() } },
      { returnDocument: 'after' },
    );
}
