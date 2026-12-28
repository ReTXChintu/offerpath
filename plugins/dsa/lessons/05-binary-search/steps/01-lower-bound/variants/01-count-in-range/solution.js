function countInRange(sorted, low, high) {
  // First index with a value >= x.
  const lowerBound = (x) => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid] < x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  if (low > high) return 0;
  return lowerBound(high + 1) - lowerBound(low);
}
