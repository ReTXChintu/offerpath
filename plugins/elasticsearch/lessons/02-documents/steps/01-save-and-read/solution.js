export async function saveProduct(client, product) {
  const res = await client.index({ index: 'products', id: product.sku, document: product });
  return res.result;
}

export async function getProduct(client, sku) {
  try {
    const res = await client.get({ index: 'products', id: sku });
    return res._source;
  } catch (err) {
    if (err.statusCode === 404) return null;
    throw err;
  }
}

export async function setPrice(client, sku, price) {
  await client.update({ index: 'products', id: sku, doc: { price } });
}
