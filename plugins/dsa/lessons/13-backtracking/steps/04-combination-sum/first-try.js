function combinationSum(candidates, target) {
  // Every ordered sequence that adds up to target, then remove the repeats.
  const seqs = [];
  const go = (left, path) => {
    if (left === 0) seqs.push(path);
    for (const c of candidates) if (c <= left) go(left - c, [...path, c]);
  };
  go(target, []);
  const seen = new Set();
  const out = [];
  for (const s of seqs) {
    const sorted = [...s].sort((x, y) => x - y);
    const key = sorted.join(',');
    if (!seen.has(key)) {
      seen.add(key);
      out.push(sorted);
    }
  }
  return out;
}
