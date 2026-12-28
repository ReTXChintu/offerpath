---
id: binary-search
title: Binary search
order: 5
minutes: 17
interviewWeight: 3
topics: [binary search, sorted arrays, binary search on the answer]
---

## concept
**Binary search** halves the search space each step: `O(log n)`. A million items need only 20 steps. It works whenever you can answer "is the answer left or right of here?". That is true for a sorted array, and also for many "find the smallest value that works" problems.

## step lower-bound
title: First position >= target
kind: code
lang: javascript
check: tests
medals: true
minutes: 6

### concept
**Pattern: binary search for a boundary.** Don't search for "the value". Search for the **first index where `sorted[i] >= target`** (called *lower bound*). This one template answers "is it there?", "where would it go?", "first of the repeats" and "how many are smaller?".

Keep the answer inside `[lo, hi]` with `hi = sorted.length` (the answer can be "after the end"):

- `sorted[mid] < target`: `mid` is too small, the answer is after it.
- otherwise: `mid` could be the answer, keep it in the range.
- stop when `lo === hi`.

- Brute force: scan from the left. **O(n)** per search.
- Optimal: binary search. **O(log n)** per search.

### interview
I binary search for a boundary, the first index whose value is at least the target, keeping the answer between lo and hi. That handles missing values and duplicates with one template, and it's O(log n). I compute mid as lo plus hi divided by two with a floor, and I make sure each branch shrinks the range so the loop always ends.

### task
`sorted` is sorted in increasing order and may have repeats. Write `lowerBound(sorted, target)`: the first index `i` with `sorted[i] >= target`, or `sorted.length` if there is none.

### hints
1. You don't need to find the exact value. Ask instead: is the middle value still smaller than the target? What does that tell you about where the answer is?
2. Start with lo at 0 and hi at the length. If the middle value is smaller than the target, the answer is after the middle; otherwise the middle may be the answer, so hi becomes the middle. Stop when the two meet.

## step endless-loop
title: Why does it never stop?
kind: predict
minutes: 3
answer: 1

### concept
Most binary search bugs are **off by one**: the range does not shrink, and the loop runs forever. Check the last case: two elements left, `hi = lo + 1`.

### interview
The classic binary search bug is a range that stops shrinking. I check the case with two elements left: mid must move lo or hi every time, so with lo set to mid I'd round mid up, or I set lo to mid plus one.

### task
This function looks for the **last** index with `sorted[i] <= target`. Sometimes it never returns. Why?

```js
function lastAtMost(sorted, target) {
  let lo = 0, hi = sorted.length - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (sorted[mid] <= target) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
```

### choices
1. `Math.floor` can make `mid` bigger than `hi`.
2. When `hi = lo + 1`, `mid` equals `lo`; if `sorted[mid] <= target`, `lo` stays the same forever.
3. The loop should be `while (lo <= hi)`.
4. `hi` must start at `sorted.length`.

### why
With two elements left, `Math.floor((lo + hi) / 2)` is `lo`. If that value is `<= target`, the code sets `lo = mid`, which is `lo` again: nothing changes, so the loop never ends. Fix: round **up** (`Math.ceil`) when the branch is `lo = mid`, or use the `lo = mid + 1` style from the last step.

## step ship-capacity
title: Binary search on the answer
kind: code
lang: javascript
check: tests
medals: true
minutes: 7

### concept
**Pattern: binary search on the answer.** Sometimes you don't search an array; you search the **answer itself**. It works when:

1. you can check one guess quickly ("can a ship of capacity `c` carry everything in `days` days?"), and
2. the check is **monotonic**: if `c` works, every bigger capacity works too.

Then binary search between the smallest possible answer and the biggest possible answer, for the first one that works.

Here: the capacity is at least the heaviest package, and at most the total weight. The check is one greedy pass (fill a day until the next package doesn't fit).

- Brute force: try every capacity from the heaviest upwards. **O(n · S)** (S is the total weight).
- Optimal: binary search the capacity. **O(n · log S)**.

The same idea solves "Koko eating bananas", "split array largest sum", "minimum days to make bouquets".

### interview
The answer is a capacity, and if a capacity works then every bigger one works too, so I can binary search on it. The range goes from the heaviest package to the total weight; for each guess I check it greedily in O(n). That's O(n log S) instead of trying every capacity.

### task
Packages must be shipped **in the given order**, at most `capacity` weight per day. Write `shipWithinDays(weights, days)`: the smallest capacity that ships them all within `days` days.

### hints
1. If you knew the capacity, how would you count the days needed? And if some capacity works, does a bigger one also work?
2. Write a helper that checks one capacity with one pass. Then binary search the capacity between the heaviest package and the total weight, keeping the smallest one that works.
