function mergeIntervals(intervals) {
  let list = intervals.map(([s, e]) => [s, e]);
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < list.length && !merged; i++) {
      for (let j = i + 1; j < list.length && !merged; j++) {
        const [a, b] = [list[i], list[j]];
        if (a[0] <= b[1] && b[0] <= a[1]) {
          list[i] = [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
          list.splice(j, 1);
          merged = true;
        }
      }
    }
  }
  return list.sort((a, b) => a[0] - b[0]);
}
