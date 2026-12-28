---
id: sliding-window
title: Sliding window
order: 3
minutes: 16
interviewWeight: 3
topics: [sliding window, arrays, strings, substring]
---

## concept
A **sliding window** is a range `[left, right]` that moves over an array or a string. Instead of computing each range again from zero, you **update** it: add what comes in on the right, remove what goes out on the left. Words that point to it: *subarray*, *substring*, *consecutive*, *longest*, *shortest*, *at most k*.

## step window-cost
title: What does the window cost?
kind: predict
minutes: 2
answer: 0

### concept
In a sliding window, `right` moves forward on every round. `left` only ever moves forward too, never back.

### interview
In a sliding window both pointers only move forward, so each element enters the window once and leaves once. Even with a while loop inside the for loop, the total work is O(n).

### task
What is the time complexity of this function? `n` is the length of `s`.

```js
function longestWithAtMostTwo(s) {
  const count = new Map();
  let left = 0, best = 0;
  for (let right = 0; right < s.length; right++) {
    count.set(s[right], (count.get(s[right]) ?? 0) + 1);
    while (count.size > 2) {
      const c = s[left];
      count.set(c, count.get(c) - 1);
      if (count.get(c) === 0) count.delete(c);
      left++;
    }
    best = Math.max(best, right - left + 1);
  }
  return best;
}
```

### choices
1. `O(n)`
2. `O(n log n)`
3. `O(n²)`
4. `O(n · k)` where k is the window size

### why
The `while` loop is inside the `for` loop, but `left` only moves forward and never passes `right`. Over the whole run, `left++` happens at most `n` times in total. So the work is `n` steps for `right` plus at most `n` for `left`: **O(n)**. This "amortized" argument is the key to every sliding window.

## step max-window-sum
title: Best sum of k in a row
kind: code
lang: javascript
check: tests
medals: true
minutes: 5

### concept
**Pattern: fixed-size window.** The sum of the next window is the sum of this one, **plus** the number coming in, **minus** the number going out. No need to add up `k` numbers again.

- Brute force: add up every window from scratch. **O(n · k)**.
- Optimal: keep a running sum. **O(n)**.

### interview
For a fixed window of size k, I compute the first window's sum once and then slide: add the new element and subtract the one that leaves. Each step is O(1), so the whole thing is O(n) instead of O(n·k). Edge cases: k bigger than the array, and all negative numbers, so I start the best from the first window and not from zero.

### task
Write `maxWindowSum(nums, k)`: the biggest sum of `k` numbers in a row. If `k` is longer than the array (or not positive), return `null`.

### hints
1. Two windows next to each other share almost all their numbers. What changes between them?
2. Compute the first window's sum once. Then for each next window, add the number that comes in and subtract the one that leaves. Start the best value from the first window, not from zero.

## step longest-unique
title: Longest substring without repeats
kind: code
lang: javascript
check: tests
medals: true
minutes: 7

### concept
**Pattern: variable-size window.** Grow the window to the right. When the new character is already inside the window, shrink it from the left until the repeat is gone.

You can even **jump**: remember the last index of each character in a `Map`, and move `left` straight past the old copy. Careful: only jump when that old index is inside the window (`>= left`), or `left` would move back (the `'abba'` trap).

- Brute force: from every start, grow until a repeat. **O(n · m)** (m is the longest answer, up to n).
- Optimal: one window with a `Map`. **O(n)**.

### interview
I keep a window with no repeated characters and a map from each character to its last index. For each new character, if its last index is inside the window, I move the left edge just past it; then I update the best length. Each character is handled once, so it's O(n) time and O(alphabet) space.

### task
Write `longestUnique(s)`: the length of the longest substring of `s` with no repeated character.

### hints
1. Keep a window that never contains a repeat. When the new character would make a repeat, which edge of the window has to move?
2. Store each character's last index in a Map. When you meet a character again, move the left edge just past its last index, but only if that index is inside the window.
