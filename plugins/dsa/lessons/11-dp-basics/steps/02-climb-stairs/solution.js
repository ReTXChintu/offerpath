// Return the number of ways modulo 1_000_000_007.
function climbStairs(n) {
  const MOD = 1_000_000_007;
  let prev = 1; // ways to reach step i - 2 (step 0: one way, stand still)
  let cur = 1; // ways to reach step i - 1
  for (let i = 2; i <= n; i++) {
    [prev, cur] = [cur, (prev + cur) % MOD]; // ways(i) = ways(i - 1) + ways(i - 2)
  }
  return cur;
}
