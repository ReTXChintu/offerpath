---
id: dp-basics
title: Dynamic programming basics
order: 11
minutes: 22
interviewWeight: 3
topics: [dynamic programming, dp, memoization, recursion, coin change]
---

## step dp-recipe
title: "Cheat sheet: the DP recipe"
kind: read
minutes: 4

### concept
**Dynamic programming** (DP) is recursion that **remembers**. Use it when a problem asks for a count, a minimum or a maximum, and the answer for a big input is built from answers for **smaller inputs that repeat**.

Plain recursion solves the same small problems again and again: `fib(40)` makes about 330 million calls. Remember each answer once, and it is 40.

**The recipe** (say these four things out loud in the interview):

1. **State**: what does `dp[i]` mean? Write it in one sentence. "The number of ways to reach step `i`." "The best total using the first `i` houses."
2. **Choice / transition**: how is `dp[i]` built from smaller states? "The last move was 1 step or 2 steps, so `dp[i] = dp[i-1] + dp[i-2]`."
3. **Base cases**: the smallest states you know directly. `dp[0] = 1`.
4. **Order and answer**: fill from small to big, then return `dp[n]`.

Two ways to write it:

| | Top-down (memoization) | Bottom-up (tabulation) |
|---|---|---|
| How | the recursive function, plus a `Map` of answers already computed | a loop that fills an array from the base cases up |
| Good | easy to write from the brute force | no recursion depth limit, often less memory |
| Watch out | deep recursion can overflow the stack (thousands of levels) | you must find the right order |

Often only the last one or two states are needed: keep two variables instead of the whole array (`O(1)` space).

**Big-O of a DP** = (number of states) × (work per state). Climbing stairs: `n` states × `O(1)` = `O(n)`. Coin change: `amount` states × `coins` choices = `O(amount · coins)`.

### interview
I first write the brute-force recursion, then notice that it solves the same subproblems many times. I define the state in one sentence, write the transition and the base cases, and then either memoize the recursion or fill a table bottom-up. The complexity is the number of states times the work per state.

## step climb-stairs
title: Climbing stairs
kind: code
lang: javascript
check: tests
medals: true
minutes: 5

### concept
You climb `n` steps, taking 1 or 2 steps at a time. In how many ways?

- **State**: `ways(i)` = ways to stand on step `i`.
- **Choice**: the last move came from step `i - 1` (a 1-step) or `i - 2` (a 2-step): `ways(i) = ways(i - 1) + ways(i - 2)`.
- **Base**: `ways(0) = 1`, `ways(1) = 1`.

That is the Fibonacci sequence. The numbers grow fast, so return the answer **modulo 1,000,000,007** (keep the remainder after each addition).

- Brute force: plain recursion. **O(2ⁿ)**.
- Optimal: bottom-up with two variables. **O(n)** time, **O(1)** space.

### interview
To reach step i, the last move came from i minus 1 or i minus 2, so the number of ways is the sum of those two: it's Fibonacci. Plain recursion is exponential because it recomputes the same steps; I go bottom-up keeping only the last two values, which is O(n) time and O(1) space.

### task
Write `climbStairs(n)` (`n >= 1`): the number of different ways to climb `n` steps with moves of 1 or 2 steps, **modulo 1,000,000,007**.

### hints
1. Think about the very last move onto step n. Where could you have been just before it?
2. The ways for step i are the ways for i minus 1 plus the ways for i minus 2. Keep just those two numbers in a loop, and take the remainder after each addition.

## step house-robber
title: House robber
kind: code
lang: javascript
check: tests
medals: true
minutes: 6

### concept
Houses on a street hold some money. You can't rob **two neighbours**. What is the most you can take?

- **State**: the best total over the houses so far, in two versions: I **took** the last house, or I **skipped** it.
- **Choice** for the next house with `money`: take it (only if the last one was skipped): `skip + money`; or skip it: `max(take, skip)`.
- **Base**: before any house, both are `0`.

- Brute force: for each house, try "rob" and "skip" recursively. **O(2ⁿ)**.
- Optimal: one pass with two variables. **O(n)** time, **O(1)** space.

The same idea is often written as `dp[i] = max(dp[i - 1], dp[i - 2] + houses[i])`.

### interview
For each house I either rob it, adding its money to the best total that skipped the previous house, or skip it and keep the best so far. So dp of i is the max of dp of i minus 1, and dp of i minus 2 plus this house. I only need the last two values, so it's O(n) time and O(1) space.

### task
Write `rob(houses)`: the most money you can take without robbing two houses next to each other. No houses: `0`.

### hints
1. At each house you have exactly two choices. If you rob it, what do you know about the house before it?
2. Keep two running totals: the best if you robbed the previous house, and the best if you didn't. For each house compute both new totals from the old ones at the same time, and return the larger at the end.

## step coin-change
title: Coin change (fewest coins)
kind: code
lang: javascript
check: tests
medals: true
minutes: 7

### concept
Make an `amount` with the **fewest coins**, using each coin value as many times as you like.

**Greedy is wrong**: with coins `[1, 5, 6, 9]` and amount `11`, "take the biggest coin first" gives `9 + 1 + 1` (3 coins), but `5 + 6` is 2.

- **State**: `best[a]` = fewest coins that make amount `a`.
- **Choice**: the last coin was some `c`: `best[a] = min over coins c <= a of best[a - c] + 1`.
- **Base**: `best[0] = 0`; everything else starts as `Infinity` ("not possible yet").
- **Answer**: `best[amount]`, or `-1` if it is still `Infinity`.

- Brute force: recursion over every coin for every amount. **Exponential**.
- Optimal: bottom-up table. **O(amount · coins)** time, **O(amount)** space.

### interview
Greedy fails for arbitrary coins, so I use DP: best of a is the fewest coins for amount a, and it's one plus the minimum of best of a minus c over the coins that fit. Best of zero is zero and the rest start at infinity, which also handles impossible amounts. Filling the table is O(amount times coins).

### task
Write `coinChange(coins, amount)`: the fewest coins that add up to exactly `amount`, or `-1` if it can't be done. Each coin value can be used any number of times.

### hints
1. Imagine the last coin you used. If it was c, what smaller problem is left? Is the same smaller amount needed again and again?
2. Make an array from zero to the amount, filled with Infinity except a zero at index zero. For each amount from one upwards, try every coin that fits and keep the smallest count plus one. Infinity at the end means minus one.
