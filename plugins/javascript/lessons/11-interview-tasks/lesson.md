---
id: interview-tasks
title: Classic interview tasks
order: 11
minutes: 38
interviewWeight: 3
topics: [javascript, throttle, flatten, curry, deep equal, promise pool, retry, event emitter]
---

## concept
These are the small functions interviewers ask you to write live. For each one: say the plan in one sentence first, then write it, then name an edge case. That shows how you think.

## step throttle
title: throttle
kind: code
lang: javascript
check: script
minutes: 5

### concept
**Throttle** lets a function run **at most once every `ms`**, even while calls keep coming. Debounce waits for the calls to stop; throttle keeps a steady rhythm.

The simplest version is "leading edge": the first call runs at once, then every call is **ignored** until `ms` has passed since the last run.

```
calls:   x x x x x x x x x x      (every 50 ms)
runs:    x . . . x . . . x .      (throttle 200 ms)
```

You need to remember **when** it last ran (or whether a wait is in progress), so a closure again. Use `Date.now()` (or a timer flag).

Some libraries also run once more at the end with the last arguments ("trailing edge"), so the final position after a scroll is not lost. Mention it; you don't have to build it here.

### interview
Throttle runs a function at most once per interval, so a stream of events like scroll or mousemove becomes a steady rate. I keep the time of the last run in a closure: if enough time has passed I run it and update the time, otherwise I drop the call. Lodash's version can also fire a trailing call with the last arguments.

### task
Write `throttle(fn, ms)`. The returned function:

- calls `fn` **at once** on the first call, with that call's arguments, and returns nothing special;
- ignores every call made less than `ms` after the last run;
- runs again on the first call made `ms` or more after the last run;
- keeps `this`.

The checks use virtual time; `Date.now()` moves with it.

### hints
1. Keep the time of the last run in the closure. Start it so that the very first call always runs.
2. On each call compare the current time with the last run: run fn with apply and save the time only when at least ms have passed.

## step flatten
title: flatten a nested array
kind: code
lang: javascript
check: script
minutes: 5

### concept
`[1, [2, [3, [4]]]].flat(Infinity)` gives `[1, 2, 3, 4]`. In interviews you write it yourself. The idea is **recursion**: for each item, if it is an array (and you may still go deeper), flatten it and add its items; otherwise add the item.

```js
// with reduce: acc.concat(Array.isArray(x) ? flatten(x, depth - 1) : x)
```

Details that score points:

- use `Array.isArray`, not `typeof` (an array's `typeof` is `'object'`);
- support a `depth` (default `Infinity`), like the built-in;
- don't change the input;
- very deep nesting can overflow the call stack; an explicit stack (a loop) avoids that.

### interview
I flatten recursively: for each element, if it's an array and depth is left, I flatten it one level shallower and spread its items in; otherwise I push the element. Array.isArray tells arrays apart. For extremely deep input I'd switch to an iterative version with an explicit stack to avoid stack overflow.

### task
Write `flatten(arr, depth = Infinity)` **without** using the built-in `flat` or `flatMap`. It returns a new array with nested arrays flattened up to `depth` levels, keeping the order.

### hints
1. Handle one level: go through the items, and when an item is an array, add its items instead of the item itself.
2. To go deeper, call flatten on that inner array with depth minus one, and stop treating arrays specially when depth reaches zero.

## step curry
title: curry
kind: code
lang: javascript
check: script
minutes: 5

### concept
**Currying** turns `f(a, b, c)` into a chain where you can pass the arguments a few at a time: `curried(1)(2)(3)`, `curried(1, 2)(3)` or `curried(1)(2, 3)`. When enough arguments have been collected, the real function runs.

How many are "enough"? `fn.length` is the number of declared parameters (it ignores parameters with defaults and rest parameters).

The plan: return a function that collects arguments. If it now has `fn.length` or more, call `fn` with them; otherwise return **another** collecting function that remembers the arguments so far (a closure).

Currying is used for partial application: `const logError = log('error')`, or `const byId = prop('id')`.

### interview
Currying returns a function that keeps collecting arguments until it has as many as the original function declares, using fn.length, and then calls it. Each partial call returns a new function that closes over the arguments collected so far. It's useful for partial application, like presetting a logger level.

### task
Write `curry(fn)`. With `const add3 = (a, b, c) => a + b + c; const c = curry(add3);` all of these give 6: `c(1)(2)(3)`, `c(1, 2)(3)`, `c(1)(2, 3)`, `c(1, 2, 3)`. Partial results must be reusable: `const add1 = c(1)` can be used many times.

### hints
1. Write an inner function that takes the arguments collected so far, and compare their count with fn.length.
2. When there are not enough yet, return a new function that calls the inner one with the old arguments followed by the new ones. Never change a shared array, so partial results stay reusable.

## step deep-equal
title: deepEqual
kind: code
lang: javascript
check: script
minutes: 6

### concept
`===` on objects compares **references**: two different objects with the same content are not equal. A **deep equal** compares the content, recursively.

The plan:

1. If `a === b`, they are equal (same reference, or same primitive).
2. If either is not an object, or is `null`, they are not equal (`NaN` is the one primitive special case: `Object.is(NaN, NaN)` is true).
3. If one is an array and the other is not, not equal.
4. Compare the **number of keys**, then every key's value with a recursive call.

Edge cases interviewers ask about: `NaN`, `null` vs `{}`, arrays vs objects with keys `'0'`, `'1'`, different key counts (`{ a: 1 }` vs `{ a: 1, b: undefined }`), and nested arrays. (Real libraries also handle Dates, Maps, Sets and cycles.)

### interview
For deep equality I first check strict equality, then make sure both are non-null objects of the same kind, compare their key counts, and recursively compare each key's value. I treat NaN as equal to itself with Object.is and watch for arrays versus plain objects and keys with undefined values.

### task
Write `deepEqual(a, b)` for plain data: numbers, strings, booleans, `null`, `undefined`, arrays and plain objects, nested in any way. `NaN` equals `NaN`. Key order does not matter. An array never equals a plain object.

### hints
1. Start with the cheap cases: Object.is for identical values, then return false unless both are non-null objects.
2. Make sure both are arrays or both are not, compare how many keys each has, then check every key of the first exists in the second and matches with a recursive call.

## step promise-pool
title: A promise pool with a concurrency limit
kind: code
lang: javascript
check: script
minutes: 6

### concept
`Promise.all(tasks.map((t) => t()))` starts **every** task at once. With 1,000 uploads or API calls that overloads the server or hits a rate limit. A **pool** runs at most `limit` tasks at the same time: when one finishes, the next starts.

A clean way: start `limit` **workers**. Each worker loops: take the next task index, run it, store the result **at that index**, repeat until no tasks are left. Then wait for all workers with `Promise.all`.

```js
let next = 0;
async function worker() {
  while (next < tasks.length) {
    const i = next++;             // claim a task (safe: JS is single-threaded)
    results[i] = await tasks[i]();
  }
}
```

The tasks are **functions that return promises** (not promises), so they don't start until the pool calls them. Libraries: `p-limit`, `p-map`.

### interview
A promise pool runs async tasks with a concurrency limit. I start limit workers that each pull the next task index from a shared counter, await it, store the result at that index so order is kept, and continue until the queue is empty; Promise.all over the workers tells me when everything is done. The tasks are functions, so nothing starts before the pool calls it.

### task
Write `promisePool(tasks, limit)`. `tasks` is an array of functions that return promises. It resolves with all results **in task order**, never running more than `limit` tasks at the same time, and starting a new task as soon as one finishes. If a task rejects, the pool rejects with that error. An empty list resolves with `[]`.

### hints
1. Keep a shared counter of the next task to start, and a results array the same length as tasks.
2. Write one async worker that loops while tasks are left, claiming an index, awaiting that task and storing its result at that index. Start the smaller of limit and the task count workers and wait for them all.

## step retry
title: retry with exponential backoff
kind: code
lang: javascript
check: script
minutes: 6

### concept
Networks fail for a moment. **Retry** calls a failing async function again, and **exponential backoff** waits longer each time, so a struggling server gets room to recover: wait `base`, then `base × 2`, then `base × 4`, …

```
attempt 1 fails → wait 100 ms → attempt 2 fails → wait 200 ms → attempt 3 fails → wait 400 ms → attempt 4
```

Good answers also mention:

- a **maximum** number of retries, then give up with the **last** error;
- retry only **transient** errors (timeouts, 503, 429), not a 400 or a 404;
- add **jitter** (a little randomness) so many clients don't retry at the same moment;
- the operation should be **idempotent** (safe to run twice), or use an idempotency key.

### interview
I retry transient failures with exponential backoff: the delay doubles after every failed attempt, up to a maximum number of retries, and then the last error is thrown. In production I add jitter so clients don't retry in sync, I only retry errors like timeouts or 503s, and I make sure the operation is idempotent.

### task
Write `retry(fn, { retries = 3, baseMs = 100 } = {})`:

- call `fn()` (it returns a promise); if it resolves, resolve with its value;
- if it rejects, wait `baseMs × 2^k` ms (k = 0 for the first retry, then 1, 2, …) and call it again;
- after `retries` retries have failed too (so `retries + 1` calls in total), reject with the **last** error.

### hints
1. A loop over the attempt number with try and catch inside works well: return on success, remember the error on failure.
2. Wait between attempts with a promise around setTimeout, doubling the delay each time, and do not wait after the final attempt. After the loop, throw the saved error.

## step event-emitter
title: An event emitter
kind: code
lang: javascript
check: script
minutes: 6

### concept
The **observer** pattern: objects subscribe to named events and get called when the event is emitted. Node's `EventEmitter`, the DOM's `addEventListener` and most pub/sub libraries work like this.

The core is a `Map` from event name to a list (or `Set`) of listener functions:

- `on(name, fn)` adds a listener; `off(name, fn)` removes it;
- `emit(name, ...args)` calls every listener with the arguments, in the order they were added;
- `once(name, fn)` listens for one emit only: register a wrapper that removes itself, then calls `fn`.

Details that matter: copy the listener list before calling it (a listener may remove itself while you loop), and make `off` work for a `once` listener too. Forgetting `off` in a component is a classic **memory leak**.

### interview
An event emitter keeps a map from event names to listener lists. on adds, off removes, and emit calls each listener with the arguments in order, looping over a copy so listeners can unsubscribe during the emit. once wraps the listener so it removes itself after the first call. Forgetting to unsubscribe is a common memory leak.

### task
Write `class EventEmitter` with:

- `on(name, fn)` and `off(name, fn)`; `on` returns a function that unsubscribes (handy in effects);
- `emit(name, ...args)` calls the listeners in order and returns `true` if there was at least one, else `false`;
- `once(name, fn)`: `fn` runs on the next emit only. `off(name, fn)` with the original `fn` must also cancel a `once` listener.

### hints
1. Keep a Map from each name to an array of listeners. In emit, loop over a copy of the array.
2. For once, register a wrapper that removes itself and then calls fn, and remember the original fn on the wrapper (a property works), so off can find the wrapper from the original.
