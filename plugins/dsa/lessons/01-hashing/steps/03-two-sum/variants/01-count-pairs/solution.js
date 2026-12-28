function countPairs(nums, target) {
  const count = new Map(); // value -> how many times seen so far
  let pairs = 0;
  for (const x of nums) {
    pairs += count.get(target - x) ?? 0;
    count.set(x, (count.get(x) ?? 0) + 1);
  }
  return pairs;
}
