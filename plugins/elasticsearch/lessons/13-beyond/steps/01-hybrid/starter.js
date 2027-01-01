export function fuse(lists) {
  return lists.flat();
}

export async function hybridSearch(client, { text, vector }) {
  const res = await client.search({
    index: 'products',
    size: 5,
    query: { match: { name: text } },
    knn: { field: 'embedding', query_vector: vector, k: 10, num_candidates: 100 },
  });
  return res.hits.hits.map((hit) => hit._source.sku);
}
