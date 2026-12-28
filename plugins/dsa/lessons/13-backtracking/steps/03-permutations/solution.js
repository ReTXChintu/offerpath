function permutations(nums) {
  const out = [];
  const path = [];
  const used = new Array(nums.length).fill(false);
  const build = () => {
    if (path.length === nums.length) {
      out.push([...path]);
      return;
    }
    for (let i = 0; i < nums.length; i++) {
      if (used[i]) continue;
      used[i] = true; // choose
      path.push(nums[i]);
      build(); // explore
      path.pop(); // un-choose
      used[i] = false;
    }
  };
  build();
  return out;
}
