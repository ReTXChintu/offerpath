/** Reciprocal rank fusion, from the lesson before. */
function fuse(lists, k) {
  const sums = new Map();
  for (const list of lists) {
    list.forEach((row, i) => {
      const entry = sums.get(row.id) ?? { row, sum: 0 };
      entry.sum += 1 / (60 + i + 1);
      sums.set(row.id, entry);
    });
  }
  return [...sums.values()].sort((a, b) => b.sum - a.sum).slice(0, k).map((entry) => entry.row);
}

export async function searchFor({ llm, store }, user, question, k) {
  const [vector] = await llm.embed([question]);
  const lists = await Promise.all([store.vectorSearch(vector, { k: 20 }), store.keywordSearch(question, { k: 20 })]);
  // Too late: other customers' rows took the places, and their texts were already here.
  return fuse(lists, k).filter((row) => row.tenantId === user.tenantId || row.tenantId === 'public');
}
