function insertInterval(intervals, extra) {
  const out = [];
  let [start, end] = extra;
  let i = 0;
  // 1. Everything that ends before the new one starts.
  while (i < intervals.length && intervals[i][1] < start) out.push(intervals[i++]);
  // 2. Everything that overlaps: swallow it into the new one.
  while (i < intervals.length && intervals[i][0] <= end) {
    start = Math.min(start, intervals[i][0]);
    end = Math.max(end, intervals[i][1]);
    i++;
  }
  out.push([start, end]);
  // 3. Everything after it.
  while (i < intervals.length) out.push(intervals[i++]);
  return out;
}
