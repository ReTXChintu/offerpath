export async function search(client, text, today) {
  const res = await client.search({
    index: 'products',
    size: 20,
    query: {
      function_score: {
        query: { match: { name: text } },
        functions: [
          // 0 sales: 0, 100: 0.2, 50,000: 0.47. A little more than nothing, less than a word.
          { field_value_factor: { field: 'sold', modifier: 'log1p' }, weight: 0.1 },
          { gauss: { released: { origin: today, scale: '60d' } }, weight: 0.1 },
        ],
        score_mode: 'sum',
        boost_mode: 'sum',
      },
    },
  });
  return res.hits.hits.map((hit) => hit._source.sku);
}
