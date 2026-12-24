export async function midPriced(db) {
  return db
    .collection('products')
    .find({ category: 'books', price: { $gte: 100 }, price: { $lte: 500 } })
    .sort({ price: 1 })
    .toArray();
}
