export async function search(client, { text, brand, maxPrice, inStock } = {}) {
  const res = await client.search({
    index: 'products',
    size: 20,
    query: {
      bool: {
        must: [
          { match: { name: text } },
          { term: { brand } },
        ],
      },
    },
  });
  return res.hits.hits.map((hit) => ({ sku: hit._source.sku, score: hit._score }));
}
