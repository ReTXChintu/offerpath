const CANDIDATES = 20;

export function fuse(lists, k) {
  const sums = new Map();
  for (const list of lists) {
    list.forEach((row, i) => {
      const entry = sums.get(row.id) ?? { row, sum: 0 };
      entry.sum += 1 / (60 + i + 1);
      sums.set(row.id, entry);
    });
  }
  return [...sums.values()]
    .sort((a, b) => b.sum - a.sum)
    .slice(0, k)
    .map((entry) => entry.row);
}

export async function hybridSearch({ llm, store }, question, { k, where }) {
  const [vector] = await llm.embed([question]);
  const lists = await Promise.all([
    store.vectorSearch(vector, { k: CANDIDATES, where }),
    store.keywordSearch(question, { k: CANDIDATES, where }),
  ]);
  return fuse(lists, k);
}
