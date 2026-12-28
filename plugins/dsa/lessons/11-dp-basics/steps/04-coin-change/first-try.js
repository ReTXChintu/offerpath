function coinChange(coins, amount) {
  if (amount === 0) return 0;
  let best = Infinity;
  for (const c of coins) {
    if (c > amount) continue;
    const rest = coinChange(coins, amount - c);
    if (rest !== -1) best = Math.min(best, rest + 1);
  }
  return best === Infinity ? -1 : best;
}
