export async function midPriced(db) {
  return db
    .collection('products')
    .find(
      { category: { $in: ['books', 'toys'] }, price: { $gte: 100, $lte: 500 } },
      { projection: { _id: 0, name: 1, category: 1, price: 1 } },
    )
    .sort({ price: 1, name: 1 })
    .toArray();
}
