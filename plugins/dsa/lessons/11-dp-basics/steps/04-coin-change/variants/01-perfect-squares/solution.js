function numSquares(n) {
  const best = new Array(n + 1).fill(Infinity);
  best[0] = 0;
  for (let a = 1; a <= n; a++) {
    for (let k = 1; k * k <= a; k++) best[a] = Math.min(best[a], best[a - k * k] + 1);
  }
  return best[n];
}
