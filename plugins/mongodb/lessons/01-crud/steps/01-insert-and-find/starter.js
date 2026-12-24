export async function addProduct(db, product) {
  product.stock = product.stock ?? 0;
  db.collection('products').insertOne(product);
  return product.id;
}

export async function findBySku(db, sku) {
  return db.collection('products').find({ sku });
}
