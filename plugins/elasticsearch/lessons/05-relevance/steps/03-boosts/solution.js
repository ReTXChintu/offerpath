export async function search(client, text) {
  const res = await client.search({
    index: 'products',
    size: 20,
    query: {
      multi_match: { query: text, fields: ['name^3', 'description'], tie_breaker: 0.3 },
    },
  });
  return res.hits.hits.map((hit) => hit._source.sku);
}
