async function change(client, sku, fields) {
  try {
    await client.update({ index: 'products', id: sku, doc: fields, retry_on_conflict: 5 });
    return true;
  } catch (err) {
    if (err.statusCode === 404) return false;
    throw err;
  }
}

export const setPrice = (client, sku, price) => change(client, sku, { price });

export const setStock = (client, sku, stock) => change(client, sku, { stock });
