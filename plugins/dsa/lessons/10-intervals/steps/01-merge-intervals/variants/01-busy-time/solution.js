function busyTime(meetings) {
  const sorted = [...meetings].sort((a, b) => a[0] - b[0]);
  let total = 0;
  let start = null;
  let end = null;
  for (const [s, e] of sorted) {
    if (start === null || s > end) {
      if (start !== null) total += end - start; // close the last block
      start = s;
      end = e;
    } else end = Math.max(end, e);
  }
  if (start !== null) total += end - start;
  return total;
}
