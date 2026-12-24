---
id: effects
title: Effects, cleanup and dependency arrays
order: 4
minutes: 20
interviewWeight: 3
topics: [react, useeffect, effects, cleanup, stale closure, dependency array]
---

## step cleanup
title: Clean up what an effect starts
kind: code
lang: jsx
check: script
minutes: 5

### concept
`useEffect` runs code **after** React has updated the screen. It is for talking to things **outside** React: timers, subscriptions, sockets, fetching, the document title.

If the effect **starts** something, it must **stop** it. Return a cleanup function:

```jsx
useEffect(() => {
  const id = setInterval(tick, 1000);
  return () => clearInterval(id);    // cleanup
}, []);
```

React runs the cleanup:

1. when the component **unmounts** (leaves the screen);
2. **before the effect runs again** because a dependency changed.

Without cleanup, the interval keeps running after the component is gone: a memory leak, and calls to `setState` on a component that no longer exists. In development, **StrictMode mounts, unmounts and mounts again** every component once, so a missing cleanup shows up as doubled timers or listeners.

### interview
An effect runs after render to sync with something outside React, like a timer, a subscription or a socket. If it starts something, it returns a cleanup that stops it; React calls the cleanup on unmount and before the effect runs again. StrictMode in development mounts twice on purpose to reveal missing cleanups.

### task
`Ticker` (default export) gets an `every` prop (milliseconds) and shows `Ticks: N`, adding one every `every` ms. It works, but when it leaves the screen the interval keeps running. Add the cleanup.

### hints
1. setInterval returns an id. Something must use that id when the component goes away.
2. Return a function from the effect, and inside it pass the interval id to clearInterval.

## step stale-closure
title: The stale closure in an interval
kind: code
lang: jsx
check: script
minutes: 5

### concept
Each render is a function call with its **own** props and state. A function created during a render **closes over** (remembers) the values of that render.

```jsx
const [seconds, setSeconds] = useState(0);
useEffect(() => {
  const id = setInterval(() => setSeconds(seconds + 1), 1000);
  return () => clearInterval(id);
}, []);   // runs once
```

The effect runs once, in the first render, where `seconds` is `0`. The interval callback remembers **that** `seconds` forever: it sets `0 + 1` again and again. The display goes to 1 and stops. This is a **stale closure**.

Fixes:

- **Updater function**: `setSeconds((s) => s + 1)` never reads the old variable. Best here.
- Put `seconds` in the dependency array: the effect restarts every second (works, but makes a new interval each time).
- A **ref** (`useRef`) holding the latest value, when a callback must read fresh values without restarting.

The lint rule `react-hooks/exhaustive-deps` warns about these.

### interview
A stale closure is when a callback created in an earlier render keeps reading the old props or state. The classic case is setInterval in an effect with an empty dependency array that does setCount(count + 1): it keeps adding one to the first value. I fix it with an updater function, or by listing the dependency, or with a ref that holds the latest value.

### task
`Stopwatch` (default export) gets an `every` prop and should show `Seconds: N`, going up by one every `every` ms. It gets stuck at 1. Fix it without restarting the interval on every tick.

### hints
1. Which value of the seconds variable does the interval callback see? Remember the effect runs only after the first render.
2. Pass a function to the setter that takes the previous seconds and adds one. Then the callback no longer needs the variable at all.

## step dependencies
title: The dependency array
kind: code
lang: jsx
check: script
minutes: 5

### concept
The second argument of `useEffect` says **when** the effect runs again:

| You write | It runs |
|---|---|
| `useEffect(fn)` | after **every** render |
| `useEffect(fn, [])` | once, after the first render (mount) |
| `useEffect(fn, [userId])` | after the first render, and again whenever `userId` changed |

The rule: list **every** prop, state or value from the component that the effect reads. If you leave one out, the effect keeps using an old value (the screen shows user 1 after you switched to user 2). If you add an object or function created during render, it is new every time, so the effect runs after every render (sometimes in a loop).

Not everything needs an effect: a value you can **compute** from props and state (a filtered list, a full name) is just a variable in the render. Effects are for the outside world.

### interview
The dependency array lists every reactive value the effect reads; React re-runs the effect when one of them changes, with an empty array meaning only on mount and no array meaning after every render. Missing a dependency gives stale data, and an object or function made during render as a dependency re-runs it every time. Derived values don't need an effect at all.

### task
`UserProfile` (default export) gets `userId` and `loadUser(id)` (it returns a promise of `{ name }`). It shows `Loading…`, then `Name: …`. When the parent switches to another `userId`, it keeps showing the first user. Fix the effect so it loads again when `userId` changes, and **only** then (not on every render).

### hints
1. The effect reads userId, but its dependency array doesn't say so.
2. Put userId (and loadUser, which the effect also reads) in the dependency array, and show Loading again when a new load starts.

## step effect-timing
title: When does the effect run?
kind: predict
minutes: 2
answer: 1

### concept
The order in a component's life:

1. React calls your component (render) and gets JSX.
2. React updates the DOM.
3. The browser paints.
4. **Then** effects run (after paint, so they don't block it).

On the next render: render, DOM update, then the **previous** effect's cleanup, then the new effect, if its dependencies changed.

`useLayoutEffect` is the rare exception: it runs after the DOM update but **before** paint, for measuring layout without a flicker.

### interview
Effects run after React has committed the DOM and usually after the browser paints, so they don't block the screen. Before an effect runs again, React calls the previous cleanup. For measuring layout before paint there's useLayoutEffect.

### task
What is logged when `Demo` mounts?

```jsx
function Demo() {
  console.log('render');
  useEffect(() => {
    console.log('effect');
    return () => console.log('cleanup');
  }, []);
  console.log('after useEffect call');
  return <p>Hi</p>;
}
```

### choices
1. `render`, `effect`, `after useEffect call`
2. `render`, `after useEffect call`, `effect`
3. `effect`, `render`, `after useEffect call`
4. `render`, `after useEffect call`, `effect`, `cleanup`

### why
Calling `useEffect` only **registers** the effect. The whole render finishes first (both render logs), then React updates the DOM and runs the effect. The cleanup runs only on unmount (or before a re-run), not on mount. (In development, StrictMode would mount twice, adding `cleanup` and `effect` again.)
