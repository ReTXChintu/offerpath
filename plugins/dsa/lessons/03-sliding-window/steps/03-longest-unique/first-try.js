function longestUnique(s) {
  let best = 0;
  for (let start = 0; start < s.length; start++) {
    const seen = new Set();
    for (let i = start; i < s.length && !seen.has(s[i]); i++) seen.add(s[i]);
    best = Math.max(best, seen.size);
  }
  return best;
}
