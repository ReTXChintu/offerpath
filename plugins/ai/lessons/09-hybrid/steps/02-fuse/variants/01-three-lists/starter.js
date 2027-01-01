export function fuseWeighted(rankings, { k, minLists }) {
  const sums = new Map();
  for (const { rows } of rankings) {
    rows.forEach((row, place) => {
      sums.set(row.id, 1 / (60 + place));
    });
  }
  return [...sums].map(([id, sum]) => ({ id, sum })).slice(0, k);
}
