export async function search(client, { text, brand, maxPrice, inStock } = {}) {
  const filter = [];
  if (brand) filter.push({ term: { brand } });
  if (maxPrice !== undefined) filter.push({ range: { price: { lte: maxPrice } } });
  if (inStock) filter.push({ range: { stock: { gt: 0 } } });

  const res = await client.search({
    index: 'products',
    size: 20,
    query: {
      bool: {
        must: [text ? { match: { name: text } } : { match_all: {} }],
        filter,
      },
    },
  });
  return res.hits.hits.map((hit) => ({ sku: hit._source.sku, score: hit._score }));
}
