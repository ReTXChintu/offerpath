function lengthOfLIS(nums) {
  // best[i] = length of the longest increasing run that ends at i.
  const best = nums.map(() => 1);
  for (let i = 0; i < nums.length; i++) {
    for (let j = 0; j < i; j++) {
      if (nums[j] < nums[i] && best[j] + 1 > best[i]) best[i] = best[j] + 1;
    }
  }
  return nums.length ? Math.max(...best) : 0;
}
