---
id: project
title: "Mini project: design a cache and a price history"
order: 14
minutes: 20
interviewWeight: 3
topics: [lru cache, design, hash map, binary search, data structure design]
project: true
---

## concept
"Design" questions ask you to build a small class where **every method has a required Big-O**. The trick is to **combine** structures: a hash map for `O(1)` lookup, plus something that keeps an order (a linked list, a `Map`'s insertion order, a sorted array, a heap). Before you code, say the operations, the Big-O you want for each, and the structures that give it.

## step pattern-map
title: "Cheat sheet: from the problem's words to the pattern"
kind: read
minutes: 4

### concept
In the interview, read the problem twice and look for these clues. Then say the brute force and its Big-O, and name the pattern you will use to beat it.

| The problem says | Think of | Typical Big-O |
|---|---|---|
| "find a pair / complement", "seen before?", "count of each" | **hash map / set** | O(n) |
| sorted array, "pair with sum", "remove duplicates in place", palindrome | **two pointers** | O(n) |
| "subarray / substring", "longest / shortest", "at most k", "consecutive" | **sliding window** | O(n) |
| matching brackets, "undo", nested structure | **stack** | O(n) |
| "next greater / smaller", "how many days until" | **monotonic stack** | O(n) |
| sorted input, "find the first / last", "minimum capacity / speed that works" | **binary search** (on the index or on the answer) | O(log n) or O(n log S) |
| linked list, "middle", "cycle", "k-th from the end" | **fast and slow pointers**, dummy head | O(n), O(1) space |
| tree, "level", "depth", "path", "ancestor" | **DFS** (recursion) or **BFS** (by level) | O(n) |
| grid, "fewest steps", "shortest path" (all moves cost 1) | **BFS** | O(rows × cols) |
| "connected", "islands", "groups", "regions" | **DFS / flood fill** (or union-find) | O(V + E) |
| "prerequisites", "order of tasks", "dependencies" | **topological sort** | O(V + E) |
| "top k", "k-th largest", "merge k sorted", "schedule the next" | **heap** | O(n log k) |
| meetings, bookings, ranges | **sort by start**, sweep | O(n log n) |
| "number of ways", "minimum / maximum cost", choices that repeat | **dynamic programming** | states × choices |
| "all subsets / orders / combinations", puzzles | **backtracking** | output size |
| "design a class with O(1) get and put" | **hash map + an order** | O(1) each |

Size hints: `n` up to about 20 allows exponential work, a few thousand allows `O(n²)`, and `10⁵` or more needs `O(n log n)` or `O(n)`.

### interview
Before coding, I restate the problem, ask about the input size and edge cases, and say the brute force with its complexity. Then I name the bottleneck and the pattern that removes it, and the new time and space complexity. After coding I walk through a small example and the edge cases: empty input, one element, duplicates, negative numbers.

## step lru-cache
title: LRU cache
kind: code
lang: javascript
check: tests
medals: true
minutes: 8

### concept
An **LRU cache** (least recently used) keeps at most `capacity` keys. `get` and `put` must be **O(1)**. When it's full, `put` drops the key that was used longest ago. Using a key (`get` or `put`) makes it the most recent.

The classic answer is a **hash map + a doubly linked list** (move a node to the front in `O(1)`). In JavaScript there is a shortcut: a **`Map` remembers insertion order**. So:

- "make a key recent" = `delete` it and `set` it again (it moves to the end);
- "the least recently used key" = the **first** key: `map.keys().next().value`.

All of these are `O(1)`.

- Brute force: a map plus an array of keys in order; `indexOf` and `splice` to move a key. **O(capacity)** per operation.
- Optimal: one `Map` (or map + doubly linked list). **O(1)** per operation.

Say both in the interview: the `Map` trick, and that in other languages you would build the linked list.

### interview
I need O(1) lookup and O(1) reordering, so the classic design is a hash map pointing into a doubly linked list ordered by use. In JavaScript a Map keeps insertion order, so I get the same behaviour by deleting and re-inserting a key on every use, and the first key in the Map is the least recently used one to evict. Both get and put are O(1).

### task
Write `LRUCache` with `constructor(capacity)`, `get(key)` (the value, or `-1` when missing; the key becomes the most recently used) and `put(key, value)` (adds or updates the key and makes it the most recent; when that goes past the capacity, it removes the least recently used key). Both must be O(1).

### hints
1. You need fast lookup and an order of use. Which built-in JavaScript collection keeps both a key lookup and the order in which keys were added?
2. Keep one Map. On every use, delete the key and set it again, so it moves to the end. When the size passes the capacity, delete the first key the Map's keys iterator gives you.

## step time-map
title: Price history (time-based store)
kind: code
lang: javascript
check: tests
medals: true
minutes: 8

### concept
A store keeps **values over time**: `set('BTC', 'p42', 126)` says "at time 126, the price was p42". `get('BTC', 130)` asks "what was the price at time 130?": the value with the **latest timestamp that is `<=` 130**.

Timestamps for one key always grow, so the list of entries per key is **already sorted**. That is a sign for **binary search**.

- `set`: push to the key's list. **O(1)**.
- `get`: binary search the key's list for the last timestamp `<=` the time asked. **O(log n)**.

- Brute force: one list of everything, scanned on every `get`. **O(n)** per `get`.
- Optimal: a `Map` from key to a sorted list, plus binary search. **O(1)** set, **O(log n)** get.

The same design answers "the version of a document at time t", "the config at deploy time", "the score at minute 30".

### interview
I keep a map from each key to its list of timestamp and value pairs. Since timestamps only grow, each list stays sorted by appending, so set is O(1). For get I binary search for the last timestamp less than or equal to the query, which is O(log n), and return an empty string if there isn't one.

### task
Write `TimeMap` with `set(key, value, timestamp)` and `get(key, timestamp)`. `get` returns the value set for `key` with the **largest timestamp `<=` timestamp**, or `''` if there is none. For each key, `set` is called with increasing timestamps.

### hints
1. For one key, in what order do the entries arrive? What search does that order allow?
2. Keep a Map from key to an array of entries with their timestamp and value. In get, binary search that array for the first entry with a timestamp bigger than the one asked; the answer is the entry just before it, or an empty string if there is none.
