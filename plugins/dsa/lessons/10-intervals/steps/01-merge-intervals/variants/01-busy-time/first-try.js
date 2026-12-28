function busyTime(meetings) {
  let total = 0;
  if (!meetings.length) return 0;
  const from = Math.min(...meetings.map((m) => m[0]));
  const to = Math.max(...meetings.map((m) => m[1]));
  for (let t = from; t < to; t++) {
    if (meetings.some(([s, e]) => s <= t && t < e)) total++;
  }
  return total;
}
