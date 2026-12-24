export async function addProduct(db, product) {
  const res = await db.collection('products').insertOne({ stock: 0, ...product });
  return res.insertedId;
}

export async function findBySku(db, sku) {
  return db.collection('products').findOne({ sku });
}
