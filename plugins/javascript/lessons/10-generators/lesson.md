---
id: generators
title: Generators and iterators
order: 10
minutes: 5
interviewWeight: 1
topics: [javascript, generators, iterators, symbol.iterator]
---

## step range-take
title: A lazy range and take
kind: code
lang: javascript
check: script
minutes: 5

### concept
An **iterator** is an object with a `next()` method that returns `{ value, done }`. An **iterable** is an object with a `[Symbol.iterator]()` method that returns an iterator. Arrays, strings, Maps and Sets are iterables, and `for…of`, spread and destructuring all use this protocol.

A **generator function** (`function*`) is the easy way to write one. Each `yield` hands out one value and **pauses** the function until the next `next()` call:

```js
function* ids() {
  let id = 1;
  while (true) yield id++;     // infinite, but lazy: it only runs when asked
}
const gen = ids();
gen.next();   // { value: 1, done: false }
```

Because generators are **lazy**, they can describe endless sequences, paging through an API (`async function*` with `for await…of`), or streams of data, computing each value only when needed. Spreading an infinite generator (`[...ids()]`) never ends, so take only what you need.

### interview
An iterable has a Symbol.iterator method returning an iterator with next, which gives value and done; for-of and spread use that protocol. Generators create iterators easily: yield pauses the function until the next value is asked for, so they're lazy and can even be infinite. Async generators with for await are nice for paging through an API.

### task
1. Write a generator `range(start, end, step = 1)` that yields `start`, `start + step`, … while the value is **below** `end`. It must be lazy (a generator, not an array).
2. Write `take(iterable, n)` that returns an array with the first `n` values of any iterable. It must work on an **infinite** generator, so stop after `n` values.

### hints
1. Mark range with a star after the function keyword, and yield inside a loop.
2. In take, loop over the iterable with for-of, push each value, and leave the loop as soon as you have n. Check n before you read anything, so zero takes nothing.
