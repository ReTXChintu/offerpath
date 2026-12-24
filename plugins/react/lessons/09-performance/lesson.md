---
id: performance
title: memo, useCallback and useMemo
order: 9
minutes: 14
interviewWeight: 3
topics: [react, performance, react.memo, usecallback, usememo, re-renders, react compiler]
---

## concept
When a component renders, **all its children render too**, by default, even if their props did not change. That is usually fine: rendering is cheap, and React only touches the DOM where something changed. Optimise only when you **measure** a problem (React DevTools Profiler), for example a long list that renders again on every keystroke.

## step memo-callback
title: React.memo needs stable props
kind: code
lang: jsx
check: script
minutes: 6

### concept
`React.memo(Component)` skips rendering the component when its props are **the same** as last time (each prop compared with `Object.is`).

The catch: functions and objects created during render are **new every time**:

```jsx
<Row job={job} onPick={() => setPicked(job.id)} />   // a new function each render
```

`memo` sees a new `onPick`, so it renders anyway. `useCallback` keeps the **same function** between renders until its dependencies change:

```jsx
const handlePick = useCallback((id) => setPicked(id), []);
<Row job={job} onPick={handlePick} />
```

They work **together**: `memo` on the child, `useCallback` (for functions) and `useMemo` (for objects and arrays) in the parent. One without the other does nothing.

React 19's **React Compiler** can add this memoization automatically at build time.

### interview
React.memo skips a child's render when its props are shallowly equal, but inline functions and objects are new on every render, so I pair memo with useCallback for handlers and useMemo for objects. I only do it after measuring with the Profiler, and with React 19 the React Compiler can add the memoization automatically.

### task
`JobPicker` (default export) gets `jobs`. It has a notes box and a list of `Row`s; each row has a `Pick …` button, and the picked job's title is shown as `Picked: …`. Each `Row` calls `countRender('Row')`.

Typing in the notes box renders every row again. Make typing render **no rows**, and keep picking working (picking should not render the rows either).

### hints
1. Wrap Row in memo. Then check what JobPicker passes to each Row: is any prop new on every render?
2. The inline arrow for onPick is new each time. Make one stable handler with useCallback that takes the job title, and let Row call it with its own job's title.

## step use-memo
title: useMemo for an expensive value
kind: code
lang: jsx
check: script
minutes: 5

### concept
`useMemo(() => compute(a, b), [a, b])` remembers a **value** and computes it again only when a dependency changes.

Use it for:

- an **expensive** calculation (sorting or summarising thousands of rows) when the component often renders for other reasons;
- keeping an **object or array stable** so a memoized child or an effect does not see a "new" value.

Don't use it for cheap things like `a + b`: the bookkeeping costs more than it saves. And don't use it for side effects; it is for pure calculations.

`useCallback(fn, deps)` is the same as `useMemo(() => fn, deps)`: one remembers a value, the other a function.

### interview
useMemo caches the result of a calculation between renders and recomputes only when its dependencies change. I use it for expensive derived data or to keep an object reference stable for a memoized child or an effect, not for cheap values. useCallback is just useMemo for functions.

### task
`OrderStats` (default export) gets `orders` and shows the total and the biggest order, using `summarize(orders)` (it calls `countRender('summarize')`). It also has a `Toggle theme` button.

Each theme toggle runs `summarize` again. Make it run only when `orders` changes.

### hints
1. The summary depends only on orders, but it is computed on every render, including theme changes.
2. Wrap the summarize call in useMemo with orders as its only dependency.

## step memo-trio
title: Which tool?
kind: predict
minutes: 2
answer: 2

### concept
- `React.memo` remembers a **component's output**: skips its render when props are the same.
- `useMemo` remembers a **value**.
- `useCallback` remembers a **function**.

### interview
memo is for components, useMemo for values, useCallback for functions; they work together so a memoized child gets stable props.

### task
A parent renders `<Chart data={points} options={{ color: 'red' }} />`, and `Chart` is wrapped in `React.memo`. The parent renders again when an unrelated counter changes; `points` is a state array that did not change. Chart still renders every time. What is the fix?

### choices
1. Wrap `points` in `useCallback`
2. Remove `React.memo` from `Chart`
3. Make `options` stable, with `useMemo` (or a constant outside the component)
4. Add a `key` to `Chart`

### why
`points` is the same state reference, but `{ color: 'red' }` is a new object on every render, so memo sees a changed prop. Move the object out of the component or wrap it in `useMemo`. `useCallback` is for functions, and a key would remount the chart.
