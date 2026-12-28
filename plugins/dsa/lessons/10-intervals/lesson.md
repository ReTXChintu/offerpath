---
id: intervals
title: Intervals
order: 10
minutes: 18
interviewWeight: 2
topics: [intervals, sorting, merge intervals, meeting rooms, calendar]
---

## concept
An **interval** is `[start, end]`: a meeting, a booking, a range of pages. Almost every interval problem starts the same way: **sort by start**. After that, intervals that can overlap are next to each other, and one pass is enough.

Two intervals `[a, b]` and `[c, d]` overlap when `a <= d && c <= b`. Decide with the interviewer whether touching (`b === c`) counts as overlapping.

## step merge-intervals
title: Merge overlapping intervals
kind: code
lang: javascript
check: tests
medals: true
minutes: 6

### concept
**Pattern: sort by start, then extend or start a new block.** Walk the sorted intervals and keep the result's last block:

- the next interval starts before (or at) the end of the last block: **extend** the block's end, using the **maximum** of both ends (an interval can sit completely inside another);
- otherwise: start a **new** block.

- Brute force: find any two overlapping intervals, merge them, start again, until nothing overlaps. **O(n³)** in the worst case, and at least **O(n²)**.
- Optimal: sort, then one pass. **O(n log n)** time.

### interview
I sort the intervals by start, so overlapping ones are adjacent. Then I walk once and compare each interval with the last merged block: if it starts before the block ends I extend the end with the maximum, otherwise I start a new block. Sorting dominates, so it's O(n log n). I copy before sorting so I don't change the caller's array.

### task
Write `mergeIntervals(intervals)`: merge all overlapping intervals (touching ones too) and return them sorted by start. Don't change the input array.

### hints
1. The intervals come in any order, which makes overlaps hard to see. What could you do first so that overlapping intervals end up next to each other?
2. Sort a copy by start. Keep the result list; for each interval, if it starts at or before the end of the last block, set that end to the larger of the two ends; otherwise push a new block.

## step insert-interval
title: Insert an interval
kind: code
lang: javascript
check: tests
medals: true
minutes: 6

### concept
The list is **already sorted and has no overlaps**, so you don't need to sort again. One pass in **three parts**:

1. copy the intervals that **end before** the new one starts;
2. **swallow** every interval that overlaps the new one: the new start is the smallest start, the new end the biggest end;
3. push the (grown) new interval, then copy the rest.

- Brute force: add it, then merge pairs again and again. **O(n²)** or worse.
- Push and run "merge intervals" again: **O(n log n)**. Fine, but it ignores that the input is sorted.
- Optimal: one pass in three parts. **O(n)**.

### interview
Because the list is sorted and non-overlapping, I do one pass in three phases: copy everything that ends before the new interval, merge everything that overlaps it into one interval by taking the min start and max end, then copy the rest. It's O(n) with no sorting.

### task
`intervals` is sorted by start and has no overlaps. Write `insertInterval(intervals, extra)`: insert `extra`, merging where needed (touching counts), and return the new sorted list.

### hints
1. The list is already sorted. Which intervals can't touch the new one at all, and where are they in the list?
2. Use one index and three loops: copy intervals whose end is smaller than the new start; then, while an interval starts at or before the new end, grow the new interval to cover it; push the new interval and copy the rest.

## step meeting-rooms
title: How many meeting rooms?
kind: code
lang: javascript
check: tests
medals: true
minutes: 6

### concept
The answer is the **most meetings running at the same moment**.

**Pattern: sweep line with two sorted lists.** Sort all start times and, separately, all end times. Walk through the starts in order. Before each start, every meeting that has **ended** by then (end `<=` start) frees a room. Then the new meeting takes a room. The biggest number of rooms in use is the answer.

A min-heap of end times (the earliest ending meeting on top) works the same way.

- Brute force: for each meeting, count the meetings running when it starts. **O(n²)**.
- Optimal: sort starts and ends, two pointers. **O(n log n)**.

### interview
The number of rooms is the maximum number of meetings that overlap at one moment. I sort the start times and the end times separately and sweep: for each start, I first release every meeting that ended by then, then take a room, and track the maximum. Sorting makes it O(n log n). A min-heap of end times is the other standard solution.

### task
Write `minRooms(meetings)`: the smallest number of rooms so that no two meetings in one room overlap. A meeting that ends at 10 and one that starts at 10 can share a room.

### hints
1. The answer is the highest number of meetings happening at once. When does that number go up, and when does it go down?
2. Make one sorted list of starts and one of ends. For each start, first move an end pointer past every end that is at or before this start (freeing rooms), then add one room, and remember the maximum.
