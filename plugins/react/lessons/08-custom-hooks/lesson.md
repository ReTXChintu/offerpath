---
id: custom-hooks
title: Custom hooks
order: 8
minutes: 14
interviewWeight: 3
topics: [react, custom hooks, usedebounce, usefetch, abortcontroller, rules of hooks]
---

## step use-debounce
title: useDebounce
kind: code
lang: jsx
check: script
minutes: 6

### concept
A **custom hook** is a function whose name starts with `use` and that calls other hooks. It lets components **share stateful logic** (not state: each component that calls the hook gets its own state).

The **rules of hooks**: call hooks only at the **top level** of a component or another hook, never inside conditions, loops or after an early `return`, and only from React functions. React identifies each hook by its **call order**, so the order must be the same on every render.

`useDebounce(value, delay)` returns the value only after it has **stopped changing** for `delay` ms. A search box uses it so the API is called once when the user pauses, not on every keystroke:

- keep the debounced value in state, starting with the first value;
- in an effect that depends on `value` and `delay`, start a timer that sets it;
- the effect's **cleanup clears the timer**, so every new keystroke cancels the previous timer. That cleanup is the whole trick.

### interview
A custom hook is a function starting with use that calls other hooks, so components can reuse stateful logic while each keeps its own state. Hooks must be called at the top level in the same order every render. For useDebounce I keep the debounced value in state and set it from a timer in an effect; the effect's cleanup clears the timer, so only the last value after a pause gets through.

### task
Write and export `useDebounce(value, delay)`. It returns `value` once `value` has not changed for `delay` ms; until then it returns the previous debounced value (at first, the starting value). Values typed in between must never show up.

### hints
1. You need a piece of state for the debounced value and an effect that runs when value or delay changes.
2. In the effect, set a timeout that copies value into the state after delay, and return a cleanup that clears that timeout.

## step use-fetch
title: useFetch with AbortController
kind: code
lang: jsx
check: script
minutes: 6

### concept
Fetching in an effect has two traps:

1. **Race conditions.** The user opens page 1, then quickly page 2. If page 1's response arrives **after** page 2's, a naive effect shows page 1's data for page 2.
2. **Wasted work.** The old request keeps running after nobody needs it.

The fix is the effect's cleanup, again. When the URL changes (or the component unmounts), the cleanup **aborts** the old request with an `AbortController`, and a flag makes sure a late answer is ignored:

```jsx
useEffect(() => {
  const controller = new AbortController();
  fetch(url, { signal: controller.signal }) …
  return () => controller.abort();
}, [url]);
```

An aborted `fetch` rejects with an error named `AbortError`. That is not a real error: don't show it to the user.

In real apps, **TanStack Query** (or SWR) does all of this plus caching, retries and refetching. Knowing how to write it yourself is a common interview task.

### interview
In a fetching effect I create an AbortController, pass its signal to fetch and abort in the cleanup, so changing the URL or unmounting cancels the old request and a late response can't overwrite newer data. I ignore AbortError, and I keep loading, data and error in state. In production I'd use TanStack Query for caching and retries.

### task
Write and export `useFetch(url, fetcher)`. `fetcher(url, { signal })` works like `fetch` but resolves straight to the data. Return `{ data, error, loading }`:

- when `url` changes: `loading` becomes `true` (and `error` goes back to `null`) and a new request starts;
- the previous request is **aborted** (its `signal.aborted` becomes `true`) and its late answer is **ignored**;
- a failure sets `error` to the thrown `Error` and `loading` to `false`;
- an abort is not an error.

### hints
1. Create an AbortController inside the effect, pass its signal in the fetcher's second argument, and abort it in the cleanup. The effect depends on url and fetcher.
2. Before setting data or error, check whether this effect's controller was aborted; if so, do nothing. That one check handles both the race and the AbortError.
