---
id: hashing
title: Big-O, arrays and hashing
order: 1
minutes: 18
interviewWeight: 3
topics: [big-o, complexity, arrays, hashing, hash map, two sum]
---

## concept
Every lesson in this plugin is a real interview problem. Each code step has two goals:

- **Bronze**: your answer is correct (all normal checks green).
- **Silver**: it also **grows** the right way. That check only passes with the right Big-O.

The silver check times your code on a big input and on one a few times bigger, and compares the two times. With 4× the input, `O(n)` code takes about 4× as long and `O(n²)` code about 16×. Because it compares two times instead of using a stopwatch, the check is the same on a fast or a slow computer. The line under it says how your code grew.

## step big-o
title: Reading Big-O
kind: read
minutes: 4

### concept
**Big-O** says how the work grows when the input grows. We drop constants and small terms: `3n + 10` is `O(n)`.

| Big-O | Name | Typical code | Fine for n up to (in an interview, about 1 second) |
|---|---|---|---|
| `O(1)` | constant | `map.get(key)`, `arr[i]`, `push`, `pop` | anything |
| `O(log n)` | logarithmic | binary search, a heap push or pop | anything |
| `O(n)` | linear | one loop over the input | 10,000,000 |
| `O(n log n)` | n log n | sorting | 1,000,000 |
| `O(n²)` | quadratic | a loop inside a loop | 5,000 |
| `O(2ⁿ)` | exponential | all subsets, plain recursion with two calls | 20–25 |
| `O(n!)` | factorial | all orders (permutations) | 10 |

How to find it quickly:

- **Loops in a row add**: `O(n) + O(n)` is still `O(n)`.
- **Loops inside loops multiply**: `O(n) × O(n)` is `O(n²)`.
- **Halving each time** is `log n` (binary search).
- **Hidden loops count too**: `arr.includes`, `indexOf`, `shift`, `unshift`, `splice`, `slice` and the spread `[...arr]` are all `O(n)`. A `Map` or `Set` lookup is `O(1)` on average.
- **Space** counts the extra memory: a `Map` with one entry per item is `O(n)` space.

The usual trade: use `O(n)` extra **space** (a hash map) to save **time** (`O(n²)` to `O(n)`).

### interview
I start with the brute force and say its complexity, then look for the bottleneck. Usually it is a repeated search, and a hash map turns that search into an O(1) lookup, so O(n²) time becomes O(n) time with O(n) extra space.

## step nested-loop
title: What is the Big-O?
kind: predict
minutes: 2
answer: 2

### concept
The inner loop starts at `i + 1`, so it runs fewer times each round: `n - 1`, then `n - 2`, and so on. Does that change the Big-O?

### interview
A loop inside a loop over the same input is O(n²), even when the inner loop starts after i: that is about n²/2 steps, and Big-O drops the half.

### task
What is the time complexity of this function?

```js
function hasDuplicate(arr) {
  for (let i = 0; i < arr.length; i++) {
    for (let j = i + 1; j < arr.length; j++) {
      if (arr[i] === arr[j]) return true;
    }
  }
  return false;
}
```

### choices
1. `O(n)`
2. `O(n log n)`
3. `O(n²)`
4. `O(2ⁿ)`

### why
The inner loop runs `(n-1) + (n-2) + … + 1 = n(n-1)/2` times. That is about `n²/2`, and Big-O drops the constant `1/2`: **O(n²)**. With a `Set` you could do it in one pass: `O(n)`.

## step two-sum
title: Two sum
kind: code
lang: javascript
check: tests
medals: true
minutes: 6

### concept
**Pattern: hash map lookup.** For each number `x`, you need to know: "have I already seen `target - x`?" A `Map` from value to index answers that in `O(1)`.

- Brute force: try every pair. **O(n²)** time, O(1) space.
- Optimal: one pass with a `Map`. **O(n)** time, O(n) space.

Check the map **before** you add the current number. Then you never pair a number with itself.

### interview
The brute force checks every pair, which is O(n²). Instead I walk once and keep a map from value to index; for each number I look up its complement, target minus the number. That is O(n) time and O(n) space. Edge cases: duplicates like [3, 3], negative numbers, and not using the same element twice.

### task
Write `twoSum(nums, target)`. Return the indexes `[i, j]` (with `i < j`) of the two numbers that add up to `target`. If there is no such pair, return `[]`. There is at most one answer.

### hints
1. For each number, which other number would complete the pair? How can you find out quickly if you saw it before?
2. Keep a Map from a value to the index where you saw it. Look up the complement first, and only then store the current number.

### why
One pass, one `Map`: each lookup is `O(1)`, so the whole thing is `O(n)`.

## step group-anagrams
title: Group anagrams
kind: code
lang: javascript
check: tests
medals: true
minutes: 6

### concept
**Pattern: hash map with a computed key.** Two words are anagrams when they have the same letters. Give each word a **key** that is the same for all its anagrams, for example its letters sorted: `eat`, `tea` and `ate` all become `aet`. Then a `Map` from key to list groups them in one pass.

- Brute force: for each word, compare it with every group found so far. **O(n² · k log k)** (k is the word length).
- Optimal: a `Map` keyed by the sorted letters. **O(n · k log k)**.

A letter count (26 numbers joined into a string) also works as a key, and is `O(n · k)`.

### interview
I need a key that is equal for all anagrams, so I sort the letters of each word and group the words in a map by that key. That is O(n · k log k) for n words of length k. A count of each letter as the key avoids the sort.

### task
Write `groupAnagrams(words)`. Return a list of groups. Groups are in the order their first word appears, and the words in a group keep their input order.

`groupAnagrams(['eat', 'tea', 'tan', 'ate', 'nat', 'bat'])` is `[['eat', 'tea', 'ate'], ['tan', 'nat'], ['bat']]`.

### hints
1. What do all the anagrams of a word have in common, that you could compute from each word alone?
2. Sorted letters make a good key. A Map keeps keys in insertion order, so its values come out in the order of first appearance.

### why
Each word is handled once, and a `Map` lookup is `O(1)`, so the cost is just making the keys.
