function threeSum(nums) {
  const seen = new Set();
  const out = [];
  for (let i = 0; i < nums.length; i++) {
    for (let j = i + 1; j < nums.length; j++) {
      for (let k = j + 1; k < nums.length; k++) {
        if (nums[i] + nums[j] + nums[k] !== 0) continue;
        const t = [nums[i], nums[j], nums[k]].sort((x, y) => x - y);
        const key = t.join(',');
        if (!seen.has(key)) {
          seen.add(key);
          out.push(t);
        }
      }
    }
  }
  return out;
}
