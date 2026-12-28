function numSquares(n) {
  if (n === 0) return 0;
  let best = Infinity;
  for (let k = 1; k * k <= n; k++) best = Math.min(best, numSquares(n - k * k) + 1);
  return best;
}
