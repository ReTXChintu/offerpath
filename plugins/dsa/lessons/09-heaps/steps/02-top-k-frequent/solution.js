function topKFrequent(nums, k) {
  const count = new Map();
  for (const x of nums) count.set(x, (count.get(x) ?? 0) + 1);
  // Bucket sort: buckets[f] holds the values seen exactly f times.
  const buckets = Array.from({ length: nums.length + 1 }, () => []);
  for (const [x, f] of count) buckets[f].push(x);
  const out = [];
  for (let f = nums.length; f > 0 && out.length < k; f--) {
    buckets[f].sort((a, b) => a - b); // ties: the smaller value first
    for (const x of buckets[f]) {
      if (out.length === k) break;
      out.push(x);
    }
  }
  return out;
}
