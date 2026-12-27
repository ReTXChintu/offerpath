function wallOfFame(photos, count) {
  const names = [...new Set(photos.flat())];
  const times = (n) => photos.filter((p) => p.includes(n)).length;
  return names.map((n) => [n, times(n)]).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, count).map((x) => x[0]);
}
