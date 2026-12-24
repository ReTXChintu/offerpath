---
id: closures
title: Closures
order: 2
minutes: 15
interviewWeight: 3
topics: [javascript, closures, debounce, memoize]
---

## step counter
title: A counter with private state
kind: code
lang: javascript
check: script
minutes: 5

### concept
A **closure** is a function that remembers the variables of the place where it was created, even after that outer function has returned.

```js
function makeGreeter(greeting) {
  return (name) => `${greeting}, ${name}!`;   // remembers `greeting`
}
const hello = makeGreeter('Hello');
hello('Asha');   // "Hello, Asha!": makeGreeter finished long ago, greeting is still there
```

Every call of the outer function creates a **new** set of variables. So two greeters (or two counters) never share state.

Closures give you **private state**: nobody outside can read or change the variable, only the functions you return. Before `#private` class fields existed, this was the way to hide data. You also meet closures in event handlers, debounce and throttle, memoize, and React hooks (where an old closure gives you a "stale" value).

### interview
A closure is a function together with the variables from the scope where it was created. It keeps those variables alive after the outer function returns. I use closures for private state, factories, debounce and throttle, and memoization, and I watch out for stale closures in React effects and timers.

### task
Write `createCounter(start = 0)`. It returns an object with three functions:

- `increment()` adds 1 and returns the new value;
- `decrement()` subtracts 1 and returns the new value;
- `value()` returns the current value.

The count must be **private**: no `count` property on the returned object. Two counters must not share their count. Right now they do.

### hints
1. Where does the starter keep the count? Outside the function, so there is only one for everybody.
2. Move the variable inside the function. Each call of createCounter then makes its own variable, and the three returned functions close over it.

## step memoize
title: memoize: remember results
kind: code
lang: javascript
check: script
minutes: 5

### concept
**Memoization** means: remember the result of a slow, pure function for each input, and return the saved result the next time.

A closure is perfect for this: the cache lives in the outer function, and the returned function reads and writes it.

```js
function memoize(fn) {
  const cache = new Map();          // private to this memoized function
  return (arg) => { /* look in cache, else call fn and save */ };
}
```

Use a `Map`, not a plain object: a `Map` key can be any value (a number stays a number, an object works too), and there are no surprise keys like `toString`.

The classic bug: checking the cache with `if (cache.get(arg))`. When the saved result is falsy (`0`, `''`, `false`, `null`), the check fails and the function runs again. Ask the cache whether the key **exists** instead.

Only memoize **pure** functions (same input, same output, no side effects). And know that the cache grows forever unless you limit it (an LRU cache does that).

### interview
Memoization caches a pure function's result per input. I keep the cache in a closure, usually a Map, and check with has rather than a truthy get, so falsy results like zero are cached too. The trade-off is memory: an unbounded cache can leak, so for real use I'd cap it, for example with an LRU.

### task
Write `memoize(fn)` for functions with **one** argument. The returned function:

- calls `fn` only the first time it sees an argument, and returns the saved result after that;
- works when the result is falsy, like `0`;
- keeps a separate cache per memoized function.

### hints
1. Keep a Map in the closure: argument as the key, result as the value.
2. Decide with the Map's has method whether you have seen the argument. A truthy check on the value fails for a saved zero.

## step debounce
title: debounce: wait until the calls stop
kind: code
lang: javascript
check: script
minutes: 6

### concept
A search box should not call the API on every key press. **Debounce** waits until the calls **stop** for `ms` milliseconds, then runs the function **once**, with the **last** arguments.

How it works, with a closure:

1. Keep a `timer` variable in the closure.
2. On every call: cancel the old timer (`clearTimeout`) and start a new one.
3. Only the last timer survives. When it fires, it calls the function.

Typing "react" quickly (5 key presses within 300 ms) gives **one** call with `'react'`.

Pass the arguments on, and keep `this` (use a normal `function` for the returned wrapper and call `fn.apply(this, args)`), so a debounced method still works.

**Debounce vs throttle**: debounce runs once after the calls stop (search box, autosave, window resize end). Throttle runs at most once every `ms`, also while the calls go on (scroll, mouse move). Throttle is in the interview tasks lesson.

### interview
Debounce delays a function until it hasn't been called for a given time, so a burst of calls becomes one call with the last arguments. I implement it with a closure that holds a timer: each call clears the previous timer and sets a new one. I use it for search inputs and autosave; for scroll handlers I'd use throttle, which runs at most once per interval.

### task
Write `debounce(fn, ms)`. It returns a new function that:

- does not call `fn` right away;
- calls `fn` once, `ms` after the **last** call, with the last call's arguments;
- starts again for the next burst of calls.

The checks use virtual time, so the waits are instant.

### hints
1. You need one variable that survives between calls: the id of the pending timer.
2. On each call, cancel the pending timer with clearTimeout, then start a new one with setTimeout that calls fn with the arguments of this call.
