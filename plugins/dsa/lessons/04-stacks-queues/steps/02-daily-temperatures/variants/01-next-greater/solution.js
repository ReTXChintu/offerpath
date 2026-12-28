function nextGreater(nums) {
  const out = new Array(nums.length).fill(-1);
  const stack = []; // indexes still waiting for a greater number
  for (let i = 0; i < nums.length; i++) {
    while (stack.length && nums[stack[stack.length - 1]] < nums[i]) out[stack.pop()] = nums[i];
    stack.push(i);
  }
  return out;
}
