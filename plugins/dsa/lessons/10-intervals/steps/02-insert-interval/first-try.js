function insertInterval(intervals, extra) {
  const list = [...intervals.map(([s, e]) => [s, e]), [...extra]];
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < list.length && !merged; i++) {
      for (let j = i + 1; j < list.length && !merged; j++) {
        if (list[i][0] <= list[j][1] && list[j][0] <= list[i][1]) {
          list[i] = [Math.min(list[i][0], list[j][0]), Math.max(list[i][1], list[j][1])];
          list.splice(j, 1);
          merged = true;
        }
      }
    }
  }
  return list.sort((a, b) => a[0] - b[0]);
}
