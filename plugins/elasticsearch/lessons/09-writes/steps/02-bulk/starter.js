export async function indexAll(client, products, { batchSize, sleep }) {
  const res = await client.bulk({
    operations: products.flatMap((product) => [
      { index: { _index: 'products', _id: product.sku } },
      product,
    ]),
  });
  return { indexed: products.length, failed: [] };
}
