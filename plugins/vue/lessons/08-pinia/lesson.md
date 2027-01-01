---
id: pinia
title: Pinia, the store
order: 8
minutes: 17
interviewWeight: 3
topics: [pinia, vue state management, vuex]
---

## step first-store
title: One owner for the saved jobs
kind: code
lang: vue
check: script
minutes: 8

### concept
Pinia is the official store. It feels like Zustand with computed values:

```ts
export const useBasket = defineStore('basket', () => {
  const items = ref<Item[]>([]); // state
  const total = computed(() => items.value.reduce((sum, i) => sum + i.price, 0)); // getter
  function add(item: Item) {
    items.value.push(item); // action
  }
  return { items, total, add };
});
```

This is a **setup store**: refs are the state, computeds the getters, functions the actions. Return every ref, or devtools, server-side rendering and plugins don't see it. The other form, an **option store**, has `state: () => ({})`, `getters` and `actions` with `this`. You'll meet both, and only the option store has `$reset()` built in.

- `useBasket()` makes the store at its first call and gives everybody the same one. `'basket'` is its id.
- In a component: `const basket = useBasket()`, then `basket.items`, without `.value`: a store is a `reactive` object.
- There are no actions with types, no reducers and no mutations. State may be changed directly, and `$patch` changes several things at once. Teams often agree to change it only in actions, which is easier to find.
- Call `useBasket()` inside setup, an action or a guard, not at the top of a module: Pinia isn't installed yet when the file is loaded.

**Vuex** was the store before Pinia, with `mutations` and `commit`. New code uses Pinia.

### interview
Pinia is Vue's official store and replaced Vuex. A store has state, getters and actions. I write it like a composable, with refs, computeds and functions. There are no mutations, it is fully typed, and each domain has its own small store. Components call the use function and share one instance. I use it for state many distant components need, and keep local state in the component.

### task
`useSavedJobs` in `saved-jobs.ts` should be the one owner of the saved ids. Finish it, and use it in both components:

- `ids`, and `count`, which follows from it;
- `toggle(id)` adds an id or takes it out;
- `isSaved(id)` says if it is in;
- `SaveButton` shows **Save** or **Saved** for its `jobId`, and toggles it;
- `HeaderBadge` shows the count.

### hints
1. Who may change the list? Only the store. The components ask it to, and read the result.
2. In the store keep a ref with an array of numbers, a computed for its length and two functions. Return all of them. Each component calls the use function in its setup and reads the store in its template.

### why
Two components that know nothing about each other showed the same state, because both asked for the store with the id `saved-jobs` and got the same object.

## step store-refs
title: The header that stays at 0
kind: code
lang: vue
check: script
minutes: 9

### concept
A store is a reactive object, so the trap of lesson 3 is back:

```ts
const { items, add } = useBasket(); // items: the array of this moment
```

Actions are plain functions, they can be destructured. State and getters need `storeToRefs`:

```ts
const basket = useBasket();
const { items, total } = storeToRefs(basket); // refs, still connected
const { add } = basket;
```

`toRefs` would also wrap the actions; `storeToRefs` takes only state and getters.

Actions may be `async`. Pinia has no extra layer for that, no thunks. Loading and error are ordinary state. An action that several components call at the same time should send **one** request: keep the promise while it runs.

### interview
If I destructure a store, I lose reactivity for state and getters, because I copy the current values, so I use storeToRefs for them and take actions directly. Async logic goes in actions, with loading and error as state. If several components may trigger the same load, the store keeps the running promise and returns it, so there is only one request.

### task
`Header.vue` shows **0 applications** for ever, `ApplicationList.vue` an empty list, and the data is loaded twice.

- Both components call `load()` in their setup, and must go on doing so; the store sends **one** request to `/api/applications`.
- While it runs, the list says **Loading…**. If it fails (also when the answer isn't ok), it says **Could not load**.
- After a failure `load()` tries again.
- The header follows the store.

### hints
1. There are two separate problems. One is in how the components take things out of the store. The other is that nobody remembers that a request is already on its way.
2. Take state and getters with storeToRefs, and only the action directly. In the store keep the running promise in a plain variable; load returns it if there is one, and otherwise starts the request, stores the result or the failure, and forgets the promise at the end.

### why
The components stayed as simple as before: each asked for what it needs. The store knew that it was one question.
