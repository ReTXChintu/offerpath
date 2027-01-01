export function fuse(lists) {
  const scores = new Map();
  for (const list of lists) {
    list.forEach((id, i) => {
      scores.set(id, (scores.get(id) ?? 0) + 1 / (60 + i + 1));
    });
  }
  return [...scores].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

export async function hybridSearch(client, { text, vector }) {
  const [words, near] = await Promise.all([
    client.search({ index: 'products', size: 10, query: { match: { name: text } } }),
    client.search({
      index: 'products',
      size: 10,
      knn: { field: 'embedding', query_vector: vector, k: 10, num_candidates: 100 },
    }),
  ]);
  const skus = (res) => res.hits.hits.map((hit) => hit._source.sku);
  return fuse([skus(words), skus(near)]).slice(0, 5);
}
