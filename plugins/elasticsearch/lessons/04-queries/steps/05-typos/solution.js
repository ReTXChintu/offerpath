export async function search(client, text) {
  const res = await client.search({
    index: 'products',
    size: 20,
    query: {
      bool: {
        must: [{ match: { name: { query: text, operator: 'and', fuzziness: 'AUTO' } } }],
        should: [{ match_phrase: { name: { query: text, boost: 3 } } }],
      },
    },
  });
  return res.hits.hits.map((hit) => hit._source.sku);
}
