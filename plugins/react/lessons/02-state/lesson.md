---
id: state
title: State, batching and immutable updates
order: 2
minutes: 14
interviewWeight: 3
topics: [react, state, usestate, batching, immutability]
---

## step functional-updates
title: useState and functional updates
kind: code
lang: jsx
check: script
minutes: 5

### concept
`useState` gives a component memory between renders:

```jsx
const [count, setCount] = useState(0);
```

Calling `setCount(5)` does **not** change `count` right away. It asks React to render the component **again**, and in that next render `count` is 5. Inside the current render (and its event handlers), `count` is a constant snapshot.

So this adds only **one**, not three:

```jsx
setCount(count + 1);   // count is 0 here: "set it to 1"
setCount(count + 1);   // still 0: "set it to 1"
setCount(count + 1);   // "set it to 1"
```

When the new value depends on the old one, pass a **function** (an updater). React calls it with the latest value, one after another:

```jsx
setCount((c) => c + 1);
setCount((c) => c + 1);   // 0 → 1 → 2 → 3
setCount((c) => c + 1);
```

### interview
State setters don't change the variable immediately; they schedule a new render, and the current render keeps its snapshot of the value. When the next value depends on the previous one, I pass an updater function, so React applies each update to the latest value, even when several run in a row.

### task
The `Counter` (default export) shows `Count: N` and has three buttons: `+1`, `+3` and `Reset`. Right now `+3` only adds one. Fix it so `+3` really adds three. Keep the three separate updates if you like; just make each one use the latest value.

### hints
1. Each setter call in the +3 handler reads the same snapshot of count. What can you pass to the setter instead of a number?
2. Give the setter a small function that receives the previous count and returns it plus one. Do that in all three calls.

## step batching
title: Batching: one render for many updates
kind: predict
minutes: 3
answer: 2

### concept
React **batches** state updates: all the setter calls in one event handler (and, since React 18, also in timeouts, promises and native events) are collected, and the component renders **once** at the end, not once per call.

That is why reading state right after setting it still gives the **old** value: no new render has happened yet.

```jsx
function handleClick() {
  setName('Ann');
  console.log(name);   // the old name: this render's snapshot
}
```

If you need the new value in the same handler, compute it into a variable first and use that variable (`const next = count + 1; setCount(next); save(next);`).

### interview
React batches all state updates in one event, also inside timeouts and promises since React 18, and renders once at the end. That's why logging state right after setting it shows the old value: the variable is a snapshot of the current render. If I need the new value, I compute it into a local variable first.

### task
`count` starts at 0. The button is clicked **once**. What is logged, and what does the screen show after the click?

```jsx
function handleClick() {
  setCount(count + 1);
  setCount(count + 1);
  console.log(count);
}
// renders: <p>Count: {count}</p>
```

### choices
1. Logs `2`, shows `Count: 2`
2. Logs `1`, shows `Count: 2`
3. Logs `0`, shows `Count: 1`
4. Logs `0`, shows `Count: 2`

### why
Both calls read the snapshot `count = 0`, so both say "set it to 1". The log runs before the new render, so it prints `0`. After the batched render, the screen shows `Count: 1`.

## step immutable-updates
title: Update arrays and objects without mutating
kind: code
lang: jsx
check: script
minutes: 5

### concept
React decides whether to render again by comparing the **old and new state with `Object.is`**. If you change an array in place (`push`, `splice`, `sort`, or `obj.x = …`) and pass the **same** array back, React sees the same reference and may skip the render. Your change is "invisible".

Always make a **new** array or object:

| Goal | Write |
|---|---|
| add | `setItems([...items, item])` |
| remove | `setItems(items.filter((x) => x.id !== id))` |
| change one | `setItems(items.map((x) => (x.id === id ? { ...x, done: true } : x)))` |
| change a field | `setUser({ ...user, name: 'Ann' })` |

This is also what makes `React.memo` and dependency arrays work: a new reference means "changed".

### interview
React compares state by reference, so mutating an array or object and setting the same reference can skip the render. I always create new arrays and objects: spread to add, filter to remove, map to change one item. Immutability is also what lets memo and effect dependencies detect changes cheaply.

### task
`SkillList` (default export) shows a list of skills, an input and an `Add` button; each skill has a `Remove <skill>` button. Adding and removing don't show up on the screen, because the code changes the array in place. Fix both handlers so they create new arrays. Empty or repeated skills should not be added.

### hints
1. The handlers call push and splice on the state array and then set the same array again. React compares references, so it sees no change.
2. To add, build a new array that spreads the old skills and puts the new one at the end. To remove, keep every skill except the clicked one with filter.
