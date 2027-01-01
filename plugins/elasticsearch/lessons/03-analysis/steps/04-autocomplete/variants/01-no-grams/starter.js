export async function suggest(client, typed) {
  const res = await client.search({
    index: 'products',
    query: { match: { name: typed } },
  });
  return res.hits.hits.map((hit) => hit._source.name);
}
