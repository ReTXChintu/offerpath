---
id: two-pointers
title: Two pointers
order: 2
minutes: 18
interviewWeight: 3
topics: [two pointers, arrays, sorting, three sum]
---

## concept
**Two pointers** are two indexes that walk the same array, usually one from each end. Each step moves one of them, so the whole walk is `O(n)`. It works when the array is **sorted** (or when you can sort it), because then you know which pointer to move.

## step pair-sum-sorted
title: Pair sum in a sorted array
kind: code
lang: javascript
check: tests
medals: true
minutes: 5

### concept
**Pattern: two pointers from both ends.** Put `left` at the start and `right` at the end, and look at the sum:

- too small: move `left` right (a bigger number);
- too big: move `right` left (a smaller number);
- equal: done.

Each step throws away one number for good, so it is `O(n)`.

- Brute force: every pair. **O(n²)**.
- Optimal: two pointers. **O(n)** time and **O(1)** space. A `Map` would also be `O(n)`, but it needs `O(n)` space and ignores that the input is sorted.

### interview
Because the array is sorted, I use two pointers from both ends. If the sum is too small I move the left pointer, if it's too big I move the right one. Each step removes one candidate, so it's O(n) time and O(1) extra space, better than a hash map's O(n) space.

### task
`sorted` is sorted in increasing order. Write `pairSumSorted(sorted, target)`: return `[i, j]` (with `i < j`) of two numbers that add up to `target`, or `[]` if there are none.

### hints
1. The array is sorted. If the smallest plus the largest number is too big, can the largest number be part of any answer?
2. Start one index at each end. Compare the sum with the target and move exactly one index each time, towards the middle.

## step container
title: Container with most water
kind: code
lang: javascript
check: tests
medals: true
minutes: 6

### concept
`heights[i]` is a wall at position `i`. Two walls hold water: the area is `min(height) × distance`.

**Pattern: two pointers, move the weaker side.** Start with the two outer walls (the widest container). The **shorter** wall limits the area. Moving the taller wall inwards can never help (narrower, and still limited by the short one), so move the shorter one.

- Brute force: every pair of walls. **O(n²)**.
- Optimal: two pointers. **O(n)**.

### interview
I start with the widest container, one pointer at each end. The area is limited by the shorter wall, so moving the taller one can only make it worse; I always move the shorter one inwards and keep the best area. That's one pass, O(n) time and O(1) space.

### task
Write `maxArea(heights)`: the largest area two walls can hold. With fewer than two walls, return `0`.

### hints
1. Start with the widest pair: the first and the last wall. Which of the two walls limits the water?
2. Moving the taller wall inwards can never give more water. So which pointer should move each time?

## step three-sum
title: Three sum
kind: code
lang: javascript
check: tests
medals: true
minutes: 8

### concept
**Pattern: sort, then fix one number and run two pointers on the rest.** For each `a[i]`, you need two numbers after it that add up to `-a[i]`: that is the pair sum from the first step.

The hard part is **duplicates**: each triplet only once.

- Skip an `a[i]` that equals the one before it.
- After a match, move both pointers, and skip repeats of the left value.

- Brute force: three loops plus a set of seen triplets. **O(n³)**.
- Optimal: sort, then two pointers for each `i`. **O(n²)**, which is the best known for this problem.

### interview
I sort first, then fix each number in turn and look for a pair after it with two pointers, which makes it O(n²) instead of O(n³). To avoid duplicate triplets I skip equal neighbours, both for the fixed number and after each match. Sorting is O(n log n), so the total is O(n²).

### task
Write `threeSum(nums)`: return all **different** triplets `[a, b, c]` from the array with `a + b + c === 0`. The order of the triplets and of the numbers inside one triplet does not matter. Do not change `nums`.

### hints
1. If you fix the first number of the triplet, what is left is a problem you solved two steps ago. What does that problem need from the array?
2. Sort a copy. For each index, run two pointers on the part after it, looking for the negative of that number.
3. To avoid repeated triplets: skip a fixed number equal to the previous one, and after a match move past equal values.
