const MAX_TRIES = 5;

export async function indexAll(client, products, { batchSize, sleep }) {
  let indexed = 0;
  const failed = [];

  for (let start = 0; start < products.length; start += batchSize) {
    let batch = products.slice(start, start + batchSize);

    for (let attempt = 1; batch.length; attempt++) {
      const res = await client.bulk({
        operations: batch.flatMap((product) => [
          { index: { _index: 'products', _id: product.sku } },
          product,
        ]),
      });

      const again = [];
      res.items.forEach(({ index: item }, i) => {
        if (!item.error) indexed++;
        else if (item.status === 429 && attempt < MAX_TRIES) again.push(batch[i]);
        else failed.push({ sku: batch[i].sku, reason: item.error.reason });
      });

      batch = again;
      if (batch.length) await sleep(200 * 2 ** (attempt - 1));
    }
  }
  return { indexed, failed };
}
