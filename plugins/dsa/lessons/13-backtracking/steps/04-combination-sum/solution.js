function combinationSum(candidates, target) {
  const c = [...candidates].sort((x, y) => x - y);
  const out = [];
  const path = [];
  const build = (start, left) => {
    if (left === 0) {
      out.push([...path]);
      return;
    }
    for (let i = start; i < c.length; i++) {
      if (c[i] > left) break; // sorted: every later coin is too big too (pruning)
      path.push(c[i]);
      build(i, left - c[i]); // i, not i + 1: the same number may be used again
      path.pop();
    }
  };
  build(0, target);
  return out;
}
