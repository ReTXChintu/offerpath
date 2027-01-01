/** The n items whose vector is nearest to `query`, best first, each with its score. */
function nearest(items, query, n, similarity) {
  return items
    .map((item) => ({ item, score: similarity(item.vector, query) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, n);
}

export function buildIndex(rows, centres, similarity) {
  const lists = centres.map((vector) => ({ vector, rows: [] }));
  for (const row of rows) nearest(lists, row.vector, 1, similarity)[0].item.rows.push(row);
  return lists;
}

export function searchIndex(index, query, { k, probes, similarity }) {
  const candidates = nearest(index, query, probes, similarity).flatMap(({ item }) => item.rows);
  return nearest(candidates, query, k, similarity).map(({ item, score }) => ({ id: item.id, score }));
}

export function recall(found, exact) {
  if (exact.length === 0) return 1;
  const ids = new Set(found.map((f) => f.id));
  return exact.filter((e) => ids.has(e.id)).length / exact.length;
}
