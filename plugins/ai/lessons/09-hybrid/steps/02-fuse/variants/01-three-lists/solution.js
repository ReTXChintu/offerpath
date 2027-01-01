export function fuseWeighted(rankings, { k, minLists }) {
  const found = new Map();
  for (const { rows, weight } of rankings) {
    rows.forEach(({ id }, i) => {
      const entry = found.get(id) ?? { id, sum: 0, lists: 0 };
      entry.sum += weight / (60 + i + 1);
      entry.lists += 1;
      found.set(id, entry);
    });
  }
  return [...found.values()]
    .filter((entry) => entry.lists >= minLists)
    .sort((a, b) => b.sum - a.sum)
    .slice(0, k)
    .map(({ id, sum }) => ({ id, sum }));
}
