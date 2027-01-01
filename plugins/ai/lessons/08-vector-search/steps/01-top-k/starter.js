const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);

export function search(rows, query, { k, minScore, allowed }) {
  return rows
    .sort((a, b) => dot(b.vector, query) - dot(a.vector, query))
    .slice(0, k)
    .filter(allowed)
    .map((row) => ({ id: row.id, score: dot(row.vector, query) }));
}
