// Return the number of ways modulo 1_000_000_007.
function climbStairs(n) {
  if (n <= 1) return 1;
  return (climbStairs(n - 1) + climbStairs(n - 2)) % 1_000_000_007;
}
