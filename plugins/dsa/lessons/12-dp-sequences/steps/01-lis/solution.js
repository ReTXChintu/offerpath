function lengthOfLIS(nums) {
  // tails[k] = the smallest possible last value of an increasing run of length k + 1.
  const tails = [];
  for (const x of nums) {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (tails[mid] < x) lo = mid + 1;
      else hi = mid;
    }
    tails[lo] = x; // extend the longest run (lo === length) or improve a tail
  }
  return tails.length;
}
