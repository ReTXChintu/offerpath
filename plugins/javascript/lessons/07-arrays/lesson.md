---
id: arrays
title: Array methods and immutability
order: 7
minutes: 11
interviewWeight: 2
topics: [javascript, arrays, map, filter, reduce, immutability]
---

## step reduce-group
title: reduce: totals by group
kind: code
lang: javascript
check: script
minutes: 5

### concept
The three array methods you use every day all return something **new** and leave the original alone:

- `map(fn)`: a new array, same length, each item changed;
- `filter(fn)`: a new array with only the items where `fn` returns true;
- `reduce(fn, initial)`: folds the array into **one** value of any shape (a number, an object, a Map).

```js
const total = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
```

**Always pass the initial value.** Without it, `reduce` uses the **first item** as the starting accumulator and skips it. For a sum of numbers that happens to work; for anything else (an object of totals, an empty array) you get wrong results or a `TypeError`.

For grouping, ES2024 added `Object.groupBy(items, fn)` (and `Map.groupBy`), which returns the items per key. To **sum** per key you still reduce.

### interview
map transforms each item, filter keeps some items, and reduce folds the array into a single value, like a total or an object of groups; all three return new values and don't mutate the array. I always give reduce an initial value, because without it the first element becomes the accumulator, which breaks for objects and empty arrays.

### task
Write `totalsByCategory(orders)`. Each order looks like `{ id, category, amount }`. Return an object with the **sum of amounts per category**, for example `{ books: 30, games: 15 }`.

- An empty list gives `{}`.
- Don't change `orders`.

The starter forgets something important.

### hints
1. What is the accumulator on the very first call in the starter? Log it if you are not sure.
2. Give reduce a second argument: an empty object to collect the totals in. Add to a category's total, starting from zero when it is not there yet.

## step immutable-update
title: Update state without mutating it
kind: code
lang: javascript
check: script
minutes: 6

### concept
React (and Redux, Zustand, signals) decide what changed by **comparing references**: `oldState !== newState`. If you change an object **in place**, the reference stays the same and the UI does not update. So state updates must be **immutable**: build new objects along the path you change, and reuse everything else.

```js
// change the done flag of one todo
const next = {
  ...state,                                  // new outer object
  todos: state.todos.map((t) =>              // new array
    t.id === id ? { ...t, done: !t.done } : t), // new object only for the changed todo
};
```

Unchanged todos keep **the same reference**. That is what lets `React.memo` skip them.

Methods that **mutate**: `push`, `pop`, `splice`, `sort`, `reverse`, assigning to `arr[i]` or `obj.x`. Their non-mutating versions: spread, `map`, `filter`, `slice`, and since ES2023 `toSorted`, `toReversed`, `toSpliced` and `with(index, value)`.

`sort` is the sneaky one: it sorts **in place** and returns the same array. `const sorted = list.sort()` changes `list` too.

### interview
State must be updated immutably because frameworks detect changes by reference. I copy only along the path I change, with spread and map, and keep the other objects as they are so memoized children can skip rendering. I avoid in-place methods like sort, splice and push on state and use toSorted, toSpliced, with or spread instead.

### task
Write two functions. Neither may change its input.

1. `toggleTodo(state, id)` returns a new state where the todo with that `id` has `done` flipped. The state is `{ filter, todos: [{ id, title, done }] }`. Other todos must keep **the same object reference**. An unknown id returns a state with the same todos.
2. `sortedByTitle(todos)` returns a **new** array sorted by `title` (A to Z), leaving `todos` in its order.

### hints
1. Build a new outer object with spread, a new todos array with map, and a new object only for the one todo whose id matches.
2. For sorting, use the ES2023 method that returns a sorted copy, with a compare function that uses localeCompare on the titles.
