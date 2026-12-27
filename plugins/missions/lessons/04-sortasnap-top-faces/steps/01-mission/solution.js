function wallOfFame(photos, count) {
  const counts = new Map();
  for (const photo of photos) {
    for (const name of new Set(photo)) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, count)
    .map(([name]) => name);
}
