export async function search(client, text, today) {
  const res = await client.search({
    index: 'products',
    size: 20,
    query: {
      function_score: {
        query: { match: { name: text } },
        field_value_factor: { field: 'sold' },
      },
    },
  });
  return res.hits.hits.map((hit) => hit._source.sku);
}
