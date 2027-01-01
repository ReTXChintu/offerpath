const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);

export function search(rows, query, { k, minScore, allowed }) {
  return rows
    .filter((row) => allowed(row))
    .map((row) => ({ id: row.id, score: dot(row.vector, query) }))
    .filter((hit) => hit.score >= minScore)
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1))
    .slice(0, k);
}
