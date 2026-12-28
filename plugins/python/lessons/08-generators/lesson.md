---
id: generators
title: Iterators and generators
order: 8
minutes: 13
interviewWeight: 2
topics: [python, generators, yield, yield from, iterators, lazy evaluation, itertools]
---

## step yield
title: yield and yield from
kind: code
lang: python
check: lib
minutes: 6

### concept
A function with **`yield`** in it is a **generator function** (like `function*` in JS). Calling it runs **nothing** yet; it returns a generator. Each `next()` (or each pass of a `for` loop) runs the body until the next `yield`, hands out that value, and **pauses** there. When the function ends, the loop stops.

```python
def countdown(n):
    while n > 0:
        yield n
        n -= 1

list(countdown(3))   # [3, 2, 1]
```

- **Lazy**: values are made one at a time, when asked. A generator can even be endless, and the caller takes only what it needs.
- **`yield from other`** hands out every value of another iterable (or generator) in turn: the way to write recursive generators.
- **Iterables vs iterators**: a list is *iterable* (you can loop over it many times); `iter(xs)` gives an *iterator*, which is used up after one pass. A generator is an iterator.
- `itertools` has ready tools: `islice` (take some), `chain`, `groupby`, `count`, `batched` (3.12+).

### interview
A generator function uses yield: calling it returns a lazy iterator, and each next runs the body until the next yield, keeping its local state between calls. That makes it easy to stream data or even model infinite sequences with constant memory. yield from delegates to another iterable, which makes recursive generators simple.

### task
Write two **generator functions**:

1. `chunks(items, size)` yields lists of `size` items from **any iterable** (a list, or another generator), the last one possibly shorter: `list(chunks(range(5), 2))` is `[[0, 1], [2, 3], [4]]`. It must work on an endless generator too, taking only what is asked for. If `size` is less than 1, raise `ValueError` when the generator is first used.
2. `flatten(items)` yields every non-list value from a nested list, in order, at any depth: `list(flatten([1, [2, [3, 4]], 5]))` is `[1, 2, 3, 4, 5]`. Use `yield from` for the nested lists.

### hints
1. In chunks, keep a current batch list; append each item, and yield the batch and start a new one when it is full. After the loop, yield what is left if it isn't empty.
2. Don't slice or call len on the input: an endless generator has no length. Just loop over it.
3. In flatten, check each item with isinstance: a list gets handed to flatten itself through yield from; anything else is yielded as it is.

## step lazy-pipeline
title: A lazy pipeline over an endless log
kind: code
lang: python
check: lib
minutes: 6

### concept
Generators can be chained like Unix pipes: each stage takes an iterable and yields results. Nothing runs until the **last** stage asks for a value, and then each value flows through every stage, one at a time:

```python
lines = read_lines(path)            # yields lines
records = parse(lines)              # yields dicts
errors = (r for r in records if r["level"] == "ERROR")
first_ten = list(islice(errors, 10))   # stops everything after 10
```

Memory stays flat however big the input is: the same idea as Node streams, with plain functions. The one rule is: **don't build a list in the middle** (no `list(...)`, no `sorted`, no `len`), or the laziness is gone.

### interview
I build data pipelines as chained generators: each stage consumes an iterable and yields results, so values flow one at a time and memory stays constant, like streams in Node. The consumer drives it, so islice or a break stops all the stages early. Calling list or sorted in the middle breaks the laziness.

### task
Log lines look like `"2026-12-01 ERROR db timeout"`: a date, a level, then the message.

1. `parse(lines)`: a generator that yields `(level, message)` tuples. It skips empty lines (spaces only count as empty) and comment lines starting with `#`.
2. `only(level, records)`: a generator of the records with that level.
3. `first(n, level, lines)`: returns a **list** of the messages of the first `n` records with that level.

The checks feed `first` an **endless** generator of lines, so every stage must be lazy.

### hints
1. In parse, strip each line first; skip it if it is empty or starts with a hash sign. Splitting on whitespace with a max split of two gives the date, the level and the whole message.
2. only can be a short generator function, or return a generator expression.
3. In first, chain the stages and take n values with islice from itertools, then keep only the messages.
