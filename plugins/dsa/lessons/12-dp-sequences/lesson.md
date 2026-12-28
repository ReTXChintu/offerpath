---
id: dp-sequences
title: "DP on sequences: LIS and LCS"
order: 12
minutes: 18
interviewWeight: 2
topics: [dynamic programming, longest increasing subsequence, longest common subsequence, strings]
---

## concept
A **subsequence** keeps the order but may skip items: `ace` is a subsequence of `abcde`. (A *substring* or *subarray* may not skip.) Two classic DP problems are about subsequences: the longest **increasing** one in an array, and the longest **common** one of two strings (used by `diff` and git).

## step lis
title: Longest increasing subsequence
kind: code
lang: javascript
check: tests
medals: true
minutes: 8

### concept
**The O(n²) DP** (a good first answer): `best[i]` = length of the longest increasing run that **ends at** `i`. It is `1 + max(best[j])` over all `j < i` with `nums[j] < nums[i]`. The answer is the biggest `best[i]`.

**The O(n log n) way: patience sorting.** Keep `tails`: `tails[k]` is the **smallest last value** of any increasing run of length `k + 1` seen so far. `tails` is always sorted, so for each new `x`, **binary search** the first tail `>= x`:

- none: `x` extends the longest run, push it;
- otherwise: replace that tail with `x` (a run of that length can now end lower, which leaves more room later).

The answer is `tails.length`.

- Brute force: every subsequence. **O(2ⁿ)**.
- DP: **O(n²)**.
- Optimal: tails + binary search. **O(n log n)**.

### interview
The classic DP is O(n²): for each index, the longest increasing run ending there is one plus the best earlier run with a smaller value. To get O(n log n) I keep an array of the smallest possible tail for each run length; it stays sorted, so for each number I binary search the first tail that's at least as big and replace it, or append. The length of that array is the answer.

### task
Write `lengthOfLIS(nums)`: the length of the longest **strictly** increasing subsequence.

### hints
1. The O(n²) idea: for each index, what is the longest increasing run that ends exactly there? To go faster: for each possible length, which ending value would be best to remember?
2. Keep a sorted array of the smallest tail for each length. For each number, binary search the first tail that is not smaller than it (the lower bound from the binary search lesson), and put the number there; if it is past the end, the array grows.

## step tails-predict
title: What is in tails?
kind: predict
minutes: 3
answer: 2

### concept
Run the `tails` method from the last step by hand. Each number either goes at the end, or replaces the first tail that is `>=` it.

### interview
The tails array gives the right length, but it is not itself a valid subsequence: a value can replace a tail even though it comes later in the input. To rebuild the actual subsequence I'd store, for each number, a link to the previous element of its run.

### task
After processing `[3, 1, 4, 1, 5, 9, 2, 6]`, what is `tails`?

### choices
1. `[1, 4, 5, 9]`
2. `[3, 4, 5, 9]`
3. `[1, 2, 5, 6]`
4. `[1, 1, 2, 6]`

### why
`3` → `[3]`; `1` replaces 3 → `[1]`; `4` → `[1, 4]`; `1` replaces 1 → `[1, 4]`; `5` → `[1, 4, 5]`; `9` → `[1, 4, 5, 9]`; `2` replaces 4 → `[1, 2, 5, 9]`; `6` replaces 9 → `[1, 2, 5, 6]`. The length (4) is right, but `1, 2, 5, 6` is not a subsequence of the input (2 comes after 5). Only the length is the answer.

## step lcs
title: Longest common subsequence
kind: code
lang: javascript
check: tests
medals: true
minutes: 8

### concept
**Pattern: 2D DP over two strings.** `dp[i][j]` = the LCS of the first `i` letters of `a` and the first `j` letters of `b`.

- If `a[i-1] === b[j-1]`: that letter is in the LCS: `dp[i][j] = dp[i-1][j-1] + 1`.
- Otherwise drop a letter from one of them: `dp[i][j] = max(dp[i-1][j], dp[i][j-1])`.
- Base: an empty string has LCS `0` with anything (row 0 and column 0).

Each row only needs the row before it, so two rows are enough: **O(m · n)** time, **O(n)** space.

- Brute force: recursion that tries both drops at each mismatch. **O(2^(m+n))**.
- Optimal: the table. **O(m · n)**.

Edit distance (Levenshtein) uses the same table with three choices: insert, delete, replace.

### interview
I define dp of i and j as the LCS of the first i characters of a and the first j of b. If the last characters match, it's one plus dp of i minus one, j minus one; otherwise it's the max of dropping one character from either string. That's O(m times n), and since each row only depends on the previous row, I keep two rows for O(n) space.

### task
Write `lcs(a, b)`: the length of the longest common subsequence of the strings `a` and `b`.

### hints
1. Compare the last letters of both strings. If they are equal, what is left to solve? If they are not, which two smaller problems could hold the answer?
2. Fill a table with one more row than a has letters and one more column than b has, zeros on the first row and column. A match takes the diagonal value plus one; otherwise take the larger of the cell above and the cell to the left. Two rows are enough.
