---
id: backtracking
title: Recursion and backtracking
order: 13
minutes: 22
interviewWeight: 2
topics: [backtracking, recursion, subsets, permutations, combinations]
---

## concept
**Backtracking** builds answers one choice at a time and walks back to try the other choices. Every backtracking function has the same three moves:

1. **choose**: add an item to the current `path`;
2. **explore**: recurse to make the next choice;
3. **un-choose**: remove the item again (`path.pop()`), so the next choice starts clean.

Push a **copy** (`[...path]`) into the results, never `path` itself: it keeps changing.

Backtracking is used when the problem says *all* (all subsets, all orders, all combinations, all solutions to a puzzle). The output itself can be huge, so the goal is to **never build something you will throw away**: skip repeats and cut branches early (*pruning*).

## step how-many
title: How big is the output?
kind: predict
minutes: 2
answer: 1

### concept
Before you write a backtracking solution, count the answers. It tells you the best possible Big-O and whether the input size is realistic.

- Subsets of `n` different items: each item is in or out: `2ⁿ`.
- Orders (permutations) of `n` different items: `n` choices for the first, `n - 1` for the second, …: `n!`.

### interview
I first count the output: n items have 2 to the n subsets and n factorial permutations, and copying each answer costs up to n, so permutations are O(n · n!). That's why these inputs are small, around 10 to 20 items.

### task
`permutations([1, 2, 3, 4, 5, 6])` returns every order of the six numbers, each as an array of 6. How many arrays does it return, and what is the time complexity of building them all for `n` numbers?

### choices
1. 36 arrays; `O(n²)`
2. 720 arrays; `O(n · n!)`
3. 64 arrays; `O(2ⁿ)`
4. 46,656 arrays; `O(nⁿ)`

### why
`6! = 6 × 5 × 4 × 3 × 2 × 1 = 720`. There are `n!` orders and each one is an array of `n` items that you copy, so building them all is `O(n · n!)`. (`2⁶ = 64` is the number of subsets; `6⁶` is every sequence with repeats allowed, which is what a brute force wastes time on.)

## step subsets
title: Subsets with repeated values
kind: code
lang: javascript
check: tests
medals: true
minutes: 7

### concept
**Pattern: backtracking with a start index.** `build(start)` first records the current `path` (every node of the search tree is a subset), then tries each next item `i` from `start` on: choose it, `build(i + 1)`, un-choose.

**Repeats**: `[1, 2, 2]` must give `[1, 2]` once, not twice. **Sort** first so equal values are side by side. Then, inside one loop (one depth), **skip a value equal to the one just tried** (`i > start && a[i] === a[i - 1]`). The second `2` is still used when it comes right after the first one (deeper in the tree).

- Brute force: build all `2ⁿ` subsets, sort each and remove repeats with a `Set`. **O(2ⁿ · n log n)**, even when most are repeats.
- Optimal: backtracking that never makes a repeat. **O(output × n)**.

### interview
I sort the numbers so duplicates are adjacent, then backtrack with a start index, recording the path at every node. To avoid duplicate subsets I skip a number at the same depth when it equals the previous one, so each distinct subset is built exactly once. The cost is proportional to the number of distinct subsets times their length.

### task
Write `subsetsWithDup(nums)`: every **different** subset of `nums` (which may have repeated values), including the empty one. The order of the subsets and inside each subset doesn't matter.

### hints
1. With repeated values, which subsets would you build twice? What if equal values were side by side?
2. Sort a copy. Recurse with a start index: record a copy of the path, then for each index from start, skip it when it is not the first in this loop and equals the value before it; otherwise push, recurse from the next index, and pop.

## step permutations
title: Permutations
kind: code
lang: javascript
check: tests
medals: true
minutes: 6

### concept
**Pattern: backtracking with a `used` array.** At each position, try every number not used yet: mark it used and push it (choose), recurse (explore), then pop it and unmark it (un-choose). When the path has all `n` numbers, record a copy.

- Brute force: every sequence of `n` positions (`nⁿ`), keeping those with no repeats. For 8 numbers that is 16.7 million sequences for 40,320 answers.
- Optimal: backtracking. **O(n · n!)**, which is the size of the output.

### interview
I backtrack position by position with a used array: try every unused number, mark it, recurse, then undo the choice. When the path is full I push a copy. There are n factorial permutations of length n, so it's O(n · n!) time, and the recursion depth is n.

### task
Write `permutations(nums)`: every order of the numbers in `nums` (all different). The order of the results doesn't matter. An empty array has one order: `[[]]`.

### hints
1. At each position of the result, which numbers are you still allowed to place there?
2. Keep the current path and a used flag per index. When the path is full, push a copy. Otherwise, for each unused index: mark it and push its number, recurse, then pop and unmark.

## step combination-sum
title: Combination sum
kind: code
lang: javascript
check: tests
medals: true
minutes: 7

### concept
Find every **combination** (not order) of candidates that adds up to `target`; each number may be used many times.

**Pattern: backtracking with a start index and pruning.**

- To use a number again, recurse with the **same** index `i` (not `i + 1`).
- To avoid reordered copies (`[2, 3, 2]` vs `[2, 2, 3]`), never go back to a smaller index: that's what `start` is for.
- **Prune**: sort the candidates. When `c[i]` is bigger than what's left, every later one is too: `break`.

- Brute force: every ordered sequence that sums to the target, then remove reordered copies. **Exponential**, and much more than the answers.
- Optimal: backtracking in increasing order with pruning. Proportional to the number of answers (times their length), plus the cut branches.

### interview
I sort the candidates and backtrack with a start index and the amount left. Recursing with the same index allows reuse, never going back to a smaller index avoids reordered duplicates, and because the list is sorted I can break as soon as a candidate is bigger than what's left. It only builds valid combinations, so the cost follows the output size.

### task
Write `combinationSum(candidates, target)`: every different combination of `candidates` (positive, all different) that adds up to `target`. A number may be used any number of times. The order of combinations and inside one doesn't matter.

### hints
1. How can you stop the search from building both two-then-three and three-then-two? And when can a branch be abandoned early?
2. Sort a copy. Recurse with a start index and the amount left: zero left means record a copy; otherwise loop from start, break when the candidate is bigger than what's left, push it, recurse with the same index and the smaller amount, then pop.
