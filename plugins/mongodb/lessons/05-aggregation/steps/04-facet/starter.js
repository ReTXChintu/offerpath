export async function searchPage(db, category) {
  const products = db.collection('products');
  const items = await products
    .find({ category }, { projection: { _id: 0, name: 1, price: 1 } })
    .sort({ price: 1 })
    .limit(5)
    .toArray();
  const total = await products.countDocuments({ category });
  return { items, total, tags: [] };
}
