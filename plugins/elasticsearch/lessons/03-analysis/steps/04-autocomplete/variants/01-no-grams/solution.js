export async function suggest(client, typed) {
  const res = await client.search({
    index: 'products',
    size: 5,
    query: { match_bool_prefix: { name: { query: typed, operator: 'and' } } },
  });
  return res.hits.hits.map((hit) => hit._source.name);
}
