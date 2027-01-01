export async function search(client, text) {
  const res = await client.search({
    index: 'products',
    size: 20,
    query: {
      multi_match: { query: text, fields: ['name', 'description'], operator: 'and' },
    },
  });
  return res.hits.hits.map((hit) => hit._source.sku);
}
