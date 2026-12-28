function nextGreater(nums) {
  return nums.map((x, i) => {
    for (let j = i + 1; j < nums.length; j++) if (nums[j] > x) return nums[j];
    return -1;
  });
}
