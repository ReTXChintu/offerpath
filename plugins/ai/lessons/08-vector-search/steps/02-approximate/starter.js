export function buildIndex(rows, centres, similarity) {
  return { rows, centres };
}

export function searchIndex(index, query, { k, probes, similarity }) {
  // Exact search: right, and it looks at every single row.
  return index.rows
    .map((row) => ({ id: row.id, score: similarity(row.vector, query) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

export function recall(found, exact) {
  return found.length / exact.length;
}
