---
id: collections
title: Lists, dicts, sets and tuples
order: 2
minutes: 15
interviewWeight: 3
topics: [python, list, dict, set, tuple, slicing, collections, counter, defaultdict, deque]
---

## step slices-and-dicts
title: Slicing and dict basics
kind: code
lang: python
check: lib
minutes: 5

### concept
The four built-in collections, next to their JS cousins:

| Python | Like in JS | Notes |
|---|---|---|
| `list` `[1, 2]` | `Array` | ordered, changeable |
| `dict` `{"a": 1}` | `Map` / object | keys keep insertion order; any hashable key (str, int, tuple) |
| `set` `{1, 2}` | `Set` | unique items, fast `in`; `{}` is an empty **dict**, use `set()` |
| `tuple` `(1, 2)` | (none) | an unchangeable list; can be a dict key |

**Slicing** `xs[start:stop:step]` makes a copy, and `stop` is not included:

- `xs[:3]` the first three, `xs[-3:]` the last three, `xs[1:-1]` all but the ends;
- `xs[::-1]` reversed, `xs[::2]` every other item;
- a slice past the end is fine: `[1, 2][:10]` is `[1, 2]` (no error).

**Dicts**: `d["k"]` raises `KeyError` when the key is missing; `d.get("k")` gives `None` and `d.get("k", 0)` a default. Loop with `for key, value in d.items():`. `key in d` checks keys.

### interview
Lists are like arrays, dicts like Maps with insertion order, sets hold unique hashable items, and tuples are immutable, so they can be dict keys. Slicing takes start, stop and step, excludes stop and returns a copy; minus one as the step reverses. For a missing key I use get with a default instead of catching KeyError.

### task
Write three functions:

1. `page(items, number, size)` returns page `number` (counting **from 1**) of `items`, `size` items per page. Page 2 of ten items with size 4 is items 5 to 8. A page past the end is an empty list.
2. `newest_first(items)` returns a **new** list in reverse order (the original list must not change).
3. `count_words(text)` returns a dict of how many times each word appears. Split the text on whitespace and lower-case the words: `count_words("To be or not to be")` has `"to": 2` and `"be": 2`.

### hints
1. For a page, work out where it starts from the page number and the size, then take one slice from there.
2. A slice with a step of minus one gives a reversed copy and leaves the original alone.
3. For counting, loop over the words of the lower-cased text and use the dict's get method with a default of zero.

## step counter-defaultdict-deque
title: Counter, defaultdict and deque
kind: code
lang: python
check: lib
minutes: 6

### concept
The `collections` module has three tools that turn ten lines into one:

- **`Counter`** counts things: `Counter(words)` is a dict of word → count; `.most_common(2)` gives the top two as `(item, count)` tuples, most common first (ties keep first-seen order).
- **`defaultdict(list)`** creates a missing key's value on first use, so grouping is one line in a loop: `groups[key].append(item)`, no "if key not in d" check.
- **`deque(maxlen=n)`** is a double-ended queue: `append`/`appendleft` and `pop`/`popleft` are all O(1) (a list's `pop(0)` is O(n)). With `maxlen`, adding to a full deque drops the item at the other end, which is a ready-made "last n items" buffer.

```python
from collections import Counter, defaultdict, deque
```

### interview
Counter counts hashable items and most_common gives the top ones. defaultdict calls a factory for a missing key, so grouping is just append. A deque has O(1) appends and pops at both ends, unlike list.pop(0) which is O(n), and with maxlen it keeps only the last n items, which I use for queues and recent-history buffers.

### task
Write:

1. `top_skills(jobs, n)`: `jobs` is a list of dicts with a `"skills"` list. Return the `n` most common skills as `(skill, count)` tuples, most common first.
2. `by_city(people)`: `people` is a list of `(name, city)` tuples. Return a dict of city → list of names, in the order they appear. Return a plain `dict`, not a defaultdict.
3. `class Recent`: `Recent(limit)`, `.add(item)` and `.items()` returns a **list** of the last `limit` items, oldest first.

### hints
1. Counter can be updated with each job's skill list, or built from one flattened list; then ask it for the most common.
2. For grouping, a defaultdict with list as its factory lets you append to any city at once. Wrap the result with dict before you return it.
3. For Recent, keep a deque with a max length in the instance, and turn it into a list in the items method.

## step aliasing
title: Copies and aliases
kind: predict
minutes: 3
answer: 1

### concept
Assignment never copies in Python (same as JS). Three ways to copy a list: `xs[:]`, `list(xs)`, `xs.copy()`. They are **shallow**: the new list holds the same inner objects. `copy.deepcopy(x)` copies all the way down.

A classic trap: `[[0] * 3] * 2` makes a list with the **same** inner list twice.

### interview
Assignment binds another name to the same object; it never copies. Slicing, list() and copy() make shallow copies, so nested objects are still shared; deepcopy copies everything. Multiplying a list of lists repeats the same inner list, so I build grids with a comprehension instead.

### task
What does this print?

```python
grid = [[0] * 2] * 2
grid[0][0] = 9
rows = [r[:] for r in grid]
rows[1][1] = 5
print(grid, rows[1])
```

### choices
1. `[[9, 0], [0, 0]] [0, 5]`
2. `[[9, 0], [9, 0]] [9, 5]`
3. `[[9, 0], [9, 0]] [9, 0]`
4. `[[9, 5], [9, 5]] [9, 5]`

### why
`[[0] * 2] * 2` holds the same inner list twice, so setting `grid[0][0]` shows in both rows: `[[9, 0], [9, 0]]`. `rows` is built from slices, which are real copies of each row, so changing `rows[1][1]` leaves `grid` alone, and `rows[1]` is `[9, 5]`.
