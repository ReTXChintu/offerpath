export async function saveProduct(client, product) {
  await client.index({ index: 'products', document: product });
}

export async function getProduct(client, sku) {
  const res = await client.get({ index: 'products', id: sku });
  return res._source;
}

export async function setPrice(client, sku, price) {
  await client.index({ index: 'products', id: sku, document: { price } });
}
