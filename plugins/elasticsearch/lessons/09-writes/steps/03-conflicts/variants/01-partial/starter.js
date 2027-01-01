async function change(client, sku, fields) {
  const res = await client.get({ index: 'products', id: sku });
  await client.index({ index: 'products', id: sku, document: { ...res._source, ...fields } });
  return true;
}

export const setPrice = (client, sku, price) => change(client, sku, { price });

export const setStock = (client, sku, stock) => change(client, sku, { stock });
