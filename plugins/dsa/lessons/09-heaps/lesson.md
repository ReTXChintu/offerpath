---
id: heaps
title: Heaps and top-k
order: 9
minutes: 21
interviewWeight: 2
topics: [heap, priority queue, top k, merge k sorted lists]
---

## concept
A **heap** (priority queue) gives you the smallest item fast, even while items keep arriving. `push` and `pop` are `O(log n)`, `peek` is `O(1)`. Python has `heapq` and Java has `PriorityQueue`, but **JavaScript has none**, so in an interview you write a small one (about 30 lines) or say you'd use a library.

Words that point to a heap: *top k*, *k-th largest*, *k closest*, *merge k sorted*, *median of a stream*, *schedule the next task*.

## step min-heap
title: Build a MinHeap
kind: code
lang: javascript
check: tests
medals: true
minutes: 8

### concept
A heap is a **complete binary tree stored in an array**: the children of index `i` are at `2i + 1` and `2i + 2`, its parent at `(i - 1) >> 1`. The rule: **every parent is <= its children**, so the smallest item is always at index `0`.

- **push**: add at the end, then **sift up**: swap with the parent while it's smaller than the parent.
- **pop**: take index `0`, move the last item to the top, then **sift down**: swap with the smaller child while a child is smaller.

The tree is always balanced, so its height is `log n`: each operation is **O(log n)**.

- Brute force: an unsorted array, scan for the smallest on every `pop`. **O(n)** per pop, `O(n²)` for n pops.
- Optimal: a binary heap. **O(log n)** per push and pop.

### interview
JavaScript has no priority queue, so I'd write a binary heap in an array: the children of i are at 2i+1 and 2i+2. Push appends and sifts up, pop moves the last element to the root and sifts down, both O(log n) because the tree stays complete. For a max-heap I flip the comparison.

### task
Finish `MinHeap`: `push(value)` adds a number, `pop()` removes and returns the smallest (or `undefined` when empty). `peek()` and `size` are already done, and rely on the smallest value being at `items[0]`.

### hints
1. Where in the array is the parent of index i, and where are its two children? Which item must always be at index 0?
2. push: append, then while the new item is smaller than its parent, swap them and move up. pop: remember the first item, put the last item in its place, then while a child is smaller, swap with the smaller child and move down.

## step top-k-frequent
title: Top k frequent
kind: code
lang: javascript
check: tests
medals: true
minutes: 6

### concept
First count with a `Map` (`O(n)`). Then pick the `k` values with the biggest counts. Three ways, from slow to fast:

- Brute force: `k` times, scan all counts for the biggest. **O(k · u)** (u is the number of different values).
- Sort all values by count: **O(u log u)**. Often fine.
- A **min-heap of size k**: keep the k best so far; a new value only enters if it beats the smallest of them. **O(u log k)**.
- **Bucket sort**: a count is between 1 and n, so put each value in `buckets[count]` and read from the top. **O(n)**.

### interview
I count frequencies with a hash map. Then, instead of sorting everything, I either keep a min-heap of size k, which is O(n log k), or bucket the values by frequency, since a frequency is at most n, and read the buckets from the highest: that's O(n). Sorting would be O(n log n) and is a fine first answer.

### task
Write `topKFrequent(nums, k)`: the `k` values that appear most often, **most frequent first**. When two values appear equally often, the **smaller value** comes first.

### hints
1. First, how often does each value appear? Then: a count can never be bigger than the length of the array. How could you use that?
2. Count with a Map. Make an array of buckets indexed by count, and put each value in the bucket of its count. Walk the buckets from the highest count down (sorting the values inside a bucket) until you have k values.

## step merge-k-sorted
title: Merge k sorted lists
kind: code
lang: javascript
check: tests
medals: true
minutes: 7

### concept
**Pattern: a heap of "front" items.** The next value of the result is the smallest of the `k` lists' current fronts. Keep exactly those `k` fronts in a min-heap. Pop the smallest, add it to the result, and push the next value **from the same list**.

Each heap entry needs to know where it came from: store `{ value, li, i }` (the value, the list's index and the position in that list) and compare by `value`.

- Brute force: scan all `k` fronts for each of the `N` values. **O(N · k)**.
- Concatenate and sort: **O(N log N)**. Works, but ignores that the lists are sorted.
- Optimal: a heap of `k` fronts. **O(N log k)**.

### interview
The next output is always the smallest current head among the k lists, so I keep those k heads in a min-heap. I pop the smallest, append it, and push the next element from the same list. Every element goes through a heap of size k, so it's O(N log k). Divide and conquer, merging lists in pairs, gives the same bound.

### task
`lists` is an array of sorted arrays of numbers. Write `mergeKSorted(lists)`: one sorted array with every number. Don't change the input. A ready `MinHeap` that takes a compare function is in the starter.

### hints
1. At any moment, which values could be the next one in the result? How many of them are there?
2. Push the first value of each non-empty list into the heap, together with the list's index and the position. Pop the smallest, add its value to the result, and push the next position from the same list if there is one.
