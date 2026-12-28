function lcs(a, b, i = 0, j = 0) {
  if (i === a.length || j === b.length) return 0;
  if (a[i] === b[j]) return 1 + lcs(a, b, i + 1, j + 1);
  return Math.max(lcs(a, b, i + 1, j), lcs(a, b, i, j + 1));
}
