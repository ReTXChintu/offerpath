function permutations(nums) {
  const n = nums.length;
  const out = [];
  // Every sequence of n positions, keeping those that use each position once.
  for (let code = 0; code < n ** n; code++) {
    const idx = [];
    let c = code;
    for (let k = 0; k < n; k++) {
      idx.push(c % n);
      c = Math.floor(c / n);
    }
    if (new Set(idx).size === n) out.push(idx.map((i) => nums[i]));
  }
  return n === 0 ? [[]] : out;
}
