function subsetsWithDup(nums) {
  const seen = new Set();
  const out = [];
  for (let mask = 0; mask < 1 << nums.length; mask++) {
    const subset = nums.filter((_, i) => mask & (1 << i)).sort((x, y) => x - y);
    const key = subset.join(',');
    if (!seen.has(key)) {
      seen.add(key);
      out.push(subset);
    }
  }
  return out;
}
