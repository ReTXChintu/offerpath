---
id: stacks-queues
title: Stacks and queues
order: 4
minutes: 18
interviewWeight: 3
topics: [stack, queue, monotonic stack, brackets, arrays]
---

## concept
A **stack** is last in, first out (LIFO): a JavaScript array with `push` and `pop`, both `O(1)`. A **queue** is first in, first out (FIFO). Careful: `shift` and `unshift` move every other element, so they are `O(n)`, and a queue built on `shift` is slow on big inputs.

## step valid-brackets
title: Valid brackets
kind: code
lang: javascript
check: tests
medals: true
minutes: 5

### concept
**Pattern: stack for matching pairs.** Push every opening bracket. For a closing bracket, the **last** opened bracket must be its partner, so pop and compare. At the end, nothing may be left open.

- Brute force: remove `()`, `[]` and `{}` again and again until nothing changes. Each pass is `O(n)` and deep nesting needs up to `n/2` passes: **O(n²)**.
- Optimal: one pass with a stack. **O(n)** time, O(n) space.

### interview
Brackets close in reverse order of opening, which is exactly a stack. I push opening brackets, and for each closing one I pop and check that it matches; an empty stack at the end means valid. It's O(n). The edge cases are a closing bracket with nothing open, and brackets left open at the end.

### task
Write `isValid(s)`: `true` when every bracket `()`, `[]`, `{}` in `s` is closed by the right type in the right order. Other characters are ignored.

### hints
1. When you meet a closing bracket, which opening bracket must it match: the first one you saw, or the most recent one still open?
2. Push opening brackets on an array. For a closing bracket, pop and compare with its partner (a small object from closing to opening bracket helps). Return whether the array ends empty.

## step daily-temperatures
title: Days until warmer (monotonic stack)
kind: code
lang: javascript
check: tests
medals: true
minutes: 7

### concept
**Pattern: monotonic stack.** Keep a stack of **days still waiting** for a warmer day. Their temperatures go **down** from bottom to top (that is the "monotonic" part). When a warmer day comes, it answers every waiting day on top that is colder, so pop them and write their answer.

Each day is pushed once and popped at most once: **O(n)**, even with the `while` inside the `for`.

- Brute force: for each day, scan forward. **O(n²)**.
- Optimal: monotonic stack. **O(n)**.

Use it for "next greater element", "next smaller", "stock span", "largest rectangle in a histogram".

### interview
I keep a stack of indexes whose answer is not known yet, with decreasing temperatures. Each new day pops every colder day from the top, and for those the answer is the distance to today. Every index is pushed and popped once, so it's O(n) instead of the O(n²) scan.

### task
Write `dailyTemperatures(temps)`. For each day, return how many days you wait for a **warmer** temperature, or `0` if it never comes.

### hints
1. Which days are still waiting for an answer when you reach a new day? When can the new day answer them?
2. Keep a stack of indexes of waiting days. While today is warmer than the day on top, pop it and set its wait to the difference of the indexes. Then push today.

## step queue
title: A queue without shift
kind: code
lang: javascript
check: tests
medals: true
minutes: 5

### concept
`array.shift()` looks like `O(1)` but it **moves every other element** one place to the left: `O(n)`. Dequeuing `n` items with `shift` is `O(n²)`. BFS on a big graph with `shift` can be very slow.

Two simple fixes:

- **A head index**: never remove from the front; remember where the front is and move that index forward. `O(1)` per operation. (Clean up the used part now and then.)
- **Two stacks**: push into an "in" stack; when the "out" stack is empty, pop everything from "in" into "out". Each item moves at most twice: `O(1)` amortized.

### interview
JavaScript has no built-in queue, and shift is O(n) because it moves the remaining elements. For BFS or a job queue I keep an array plus a head index, or use two stacks, so enqueue and dequeue are O(1) amortized.

### task
Write a `Queue` class with `enqueue(value)`, `dequeue()` (the oldest value, or `undefined` when empty), `peek()` (the oldest value without removing it) and a `size` getter. Make every operation `O(1)`: no `shift`.

### hints
1. Removing from the front of an array is the slow part. Do you really have to remove it, or can you just remember where the front is now?
2. Keep the array and a head index. dequeue reads the value at the head and moves the head forward; size is the length minus the head.
