function freeTime(plans, from, to) {
  const gaps = [];
  let busyUntil = from;
  for (const [start, end] of [...plans].sort((a, b) => a[0] - b[0])) {
    if (start >= to) break;
    if (start > busyUntil) gaps.push([busyUntil, start]);
    busyUntil = Math.max(busyUntil, end);
  }
  if (busyUntil < to) gaps.push([busyUntil, to]);
  return gaps;
}
