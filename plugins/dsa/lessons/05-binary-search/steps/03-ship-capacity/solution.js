function shipWithinDays(weights, days) {
  // Can a ship of this capacity carry everything in time?
  const fits = (capacity) => {
    let needed = 1;
    let load = 0;
    for (const w of weights) {
      if (load + w > capacity) {
        needed++;
        load = 0;
      }
      load += w;
    }
    return needed <= days;
  };
  let lo = Math.max(...weights); // must carry the heaviest package
  let hi = weights.reduce((a, b) => a + b, 0); // everything in one day
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (fits(mid)) hi = mid; // works: try smaller
    else lo = mid + 1; // too small
  }
  return lo;
}
