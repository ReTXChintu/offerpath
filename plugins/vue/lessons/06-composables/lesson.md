---
id: composables
title: Composables, the other hooks
order: 6
minutes: 14
interviewWeight: 3
topics: [vue, vue composables, vue composition api]
---

## step use-json
title: useJson, for a URL that changes
kind: code
lang: typescript
check: script
minutes: 9

### concept
A composable is a function that uses Vue's reactivity and is called in setup. By convention its name starts with `use`. It is a custom hook, with one big difference: it runs **once** for each component, like everything in setup. So it must return refs that stay connected, and it must accept inputs that may change:

```ts
export function useAge(birthday: MaybeRefOrGetter<Date>) {
  return computed(() => yearsSince(toValue(birthday)));
}

useAge(new Date(1995, 4, 1)); // a value
useAge(birthday); // a ref
useAge(() => props.user.birthday); // a getter
```

`toValue` takes all three. The point is **where** you call it: inside a computed or a watcher it is tracked, at the top of the composable it is read once and never again.

| Custom hook | Composable |
|---|---|
| runs on every render | runs once |
| gets the newest values as arguments | gets refs or getters |
| rules: same order, not in conditions | must be called in setup, before any `await` |
| returns values | returns refs, in a plain object, so they can be destructured |

`useFetch` from VueUse, and TanStack Query for Vue, do this job in real projects. Writing a small one is a common interview task.

### interview
A composable is Vue's version of a custom hook, a function that holds stateful logic and returns refs. It runs once in setup, not on every render, so there are no order rules and no stale closures, but inputs that can change have to be passed as refs or getters. I read them with toValue inside a watcher or a computed, so they are tracked. It should clean up what it starts.

### task
Write `useJson(url)`:

- `url` may be a string, a ref or a getter. It loads at once, and again when the URL changes.
- It returns the refs `data` (`null` at first), `error` (`null` or an `Error`) and `loading`.
- While it loads, `loading` is true. The old `data` may stay; `error` is cleared.
- An answer that isn't ok sets `error` with the message **HTTP 500**, and `loading` ends.
- A new URL cancels the old request, and so does the end of the component.

### hints
1. The URL has to be read in a place where Vue is listening. And who is told both when a new run starts and when the component ends?
2. Watch a getter that returns toValue of the url, with immediate. In the callback create an AbortController and abort it in the clean-up, set loading and clear the error, fetch, check ok, store the data. In the catch, and at the end, do nothing if this run was aborted, so that an old run can't switch off the new run's loading.

### why
One watcher did everything: the first load, the reload, and the clean-up at the end, because a watcher made in setup stops with its component.

## step shared-state
title: Shared, or each its own?
kind: predict
minutes: 5
answer: 2

### concept
Where the state is created decides who shares it:

- **inside** the function: every caller gets its own, as with a React hook;
- **outside**, at the top of the module: there is one for the whole app. A module is loaded once.

The second is a tiny global store, without any library. In React that doesn't work, because nothing would render the components again. In Vue it does, since a ref tells its readers wherever it lives.

It has a danger: with **server-side rendering** the module lives as long as the server, so one visitor's state is shown to the next. That is one reason for Pinia, which makes a new store for each request.

### interview
State created inside the composable belongs to each caller. State created at module level is shared by all components, which makes a simple global store. That works in Vue because refs are reactive outside components too. With server-side rendering I avoid it, since module state is shared between requests and could leak one user's data to another; there I use Pinia.

### task
```ts
const total = ref(0);

export function useCounter() {
  const mine = ref(0);
  const add = () => {
    mine.value++;
    total.value++;
  };
  return { mine, total, add };
}
```

Two components, A and B, call `useCounter()` and show `mine / total`. You click **add** twice in A and once in B. What do they show?

### choices
1. A: 2 / 2, B: 1 / 1
2. A: 3 / 3, B: 3 / 3
3. A: 2 / 3, B: 1 / 3
4. A: 2 / 2, B: 1 / 3

### why
`mine` was made in each call, so there are two. `total` was made once, when the module was loaded, and both components read the same ref. When B added to it, A was rendered again as well.
