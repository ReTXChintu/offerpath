function subsetsWithDup(nums) {
  const a = [...nums].sort((x, y) => x - y); // repeats side by side
  const out = [];
  const path = [];
  const build = (start) => {
    out.push([...path]); // every node of the search is a subset
    for (let i = start; i < a.length; i++) {
      if (i > start && a[i] === a[i - 1]) continue; // same value at the same depth: skip
      path.push(a[i]); // choose
      build(i + 1); // explore
      path.pop(); // un-choose
    }
  };
  build(0);
  return out;
}
