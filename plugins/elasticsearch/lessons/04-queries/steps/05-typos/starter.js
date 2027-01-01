export async function search(client, text) {
  const res = await client.search({
    index: 'products',
    size: 20,
    query: {
      match: { name: { query: text, operator: 'and' } },
    },
  });
  return res.hits.hits.map((hit) => hit._source.sku);
}
