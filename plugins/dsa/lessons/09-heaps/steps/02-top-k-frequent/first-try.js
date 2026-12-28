function topKFrequent(nums, k) {
  const count = new Map();
  for (const x of nums) count.set(x, (count.get(x) ?? 0) + 1);
  const out = [];
  while (out.length < k && count.size) {
    let best = null;
    for (const [x, f] of count) {
      if (best === null || f > count.get(best) || (f === count.get(best) && x < best)) best = x;
    }
    out.push(best);
    count.delete(best);
  }
  return out;
}
