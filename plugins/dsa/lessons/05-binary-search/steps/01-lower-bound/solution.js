function lowerBound(sorted, target) {
  let lo = 0;
  let hi = sorted.length; // the answer is in [lo, hi]
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < target) lo = mid + 1; // mid is too small: answer is after it
    else hi = mid; // mid could be the answer
  }
  return lo;
}
